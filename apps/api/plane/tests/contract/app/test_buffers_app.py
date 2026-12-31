# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date
from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.db.models import Issue, IssueRelation, ProjectMember, ProjectMilestone, State, User, WorkspaceMember
from plane.schmidbaur.models import MilestoneExtension, RelationExtension
from plane.tests.factories import ProjectFactory

pytestmark = [
    pytest.mark.contract,
    pytest.mark.django_db(transaction=True),
    pytest.mark.usefixtures("resource_database_guard"),
]


def day(number):
    """Days of March 2027, the 1st is a Monday."""
    return date(2027, 3, number)


@pytest.fixture(autouse=True)
def no_tasks(mocker):
    mocker.patch("plane.utils.date_changes.model_activity.delay")
    mocker.patch("plane.utils.date_changes.issue_activity.delay")


@pytest.fixture
def project(workspace, create_user):
    project = ProjectFactory(workspace=workspace, name="Container", identifier="CON")
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    for group in ("unstarted", "completed"):
        State.objects.create(project=project, name=group, group=group, color="#888")
    return project


def add(project, name, start, end, group="unstarted", **values):
    return Issue.objects.create(
        project=project,
        name=name,
        start_date=day(start),
        target_date=day(end),
        state=State.objects.get(project=project, group=group),
        **values,
    )


@pytest.fixture
def relation(project):
    painting, assembly = add(project, "Painting", 1, 2), add(project, "Assembly", 3, 4)
    return IssueRelation.objects.create(
        project=project, issue=painting, related_issue=assembly, relation_type="finish_to_start"
    )


@pytest.fixture
def delivery(workspace, project, create_user):
    milestone = ProjectMilestone.objects.create(
        workspace=workspace,
        project=project,
        name="Delivery",
        target_date=day(12),
        original_target_date=day(12),
        owner=create_user,
    )
    MilestoneExtension.objects.create(milestone=milestone, kind="delivery", buffer_days=5)
    return milestone


def buffer_url(workspace, relation):
    return f"/api/workspaces/{workspace.slug}/relations/{relation.id}/buffer/"


class TestBetweenWorkItems:
    def test_save_and_show(self, session_client, workspace, project, relation):
        url = buffer_url(workspace, relation)
        relations_url = f"/api/workspaces/{workspace.slug}/timeline-relations/?project_ids={project.id}"
        [row] = session_client.get(relations_url).json()["results"]
        assert (row["buffer_days"], row["date_conflict"]) == (0, False)

        assert session_client.patch(url, {"buffer_days": 2}, format="json").status_code == 200
        [row] = session_client.get(relations_url).json()["results"]
        assert (row["buffer_days"], row["date_conflict"]) == (2, True)
        assert (row["source_date"], row["source_date_with_buffer"]) == (str(day(2)), str(day(4)))

        # Solving the conflict moves the successor behind the buffer
        dates_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issue-dates/"
        request = {"updates": [{"id": str(relation.issue_id)}], "followers": "ask"}
        preview = session_client.post(dates_url, request, format="json").json()
        [change] = preview["changes"]
        assert (change["name"], change["start_date"], change["target_date"]) == ("Assembly", str(day(5)), str(day(8)))

        alone = session_client.post(dates_url, {**request, "followers": "none"}, format="json").json()
        assert [(item["days"], item["buffer_days"]) for item in alone["conflicts"]] == [(-1, 2)]

        session_client.patch(url, {"buffer_days": 0}, format="json")
        assert not RelationExtension.objects.exists()

    @pytest.mark.parametrize("value", [-1, 251, "x", None])
    def test_wrong_input(self, session_client, workspace, relation, value):
        response = session_client.patch(buffer_url(workspace, relation), {"buffer_days": value}, format="json")
        assert response.status_code == 400

    def test_blocked_by_has_none(self, session_client, workspace, relation):
        relation.relation_type = "relates_to"
        relation.save()
        response = session_client.patch(buffer_url(workspace, relation), {"buffer_days": 2}, format="json")
        assert response.status_code == 400

    def test_only_members_of_the_project(self, workspace, project, relation):
        def client(role, member_of=None):
            user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
            WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
            if member_of:
                ProjectMember.objects.create(project=member_of, member=user, role=role)
            client = APIClient()
            client.force_authenticate(user=user)
            return client

        url = buffer_url(workspace, relation)
        statuses = [
            person.patch(url, {"buffer_days": 1}, format="json").status_code
            for person in (client(15, project), client(5, project), client(15))
        ]
        assert statuses[:2] == [200, 403]
        assert statuses[2] in (403, 404)


class TestBeforeDelivery:
    def read(self, client, workspace, project):
        slug = workspace.slug
        [of_all] = client.get(f"/api/workspaces/{slug}/milestones/").json()
        [of_project] = client.get(f"/api/workspaces/{slug}/projects/{project.id}/milestones/").json()
        assert of_all["buffer"] == of_project["buffer"]
        return of_all

    def test_use(self, session_client, workspace, project, delivery):
        # Without work items nobody can know
        row = self.read(session_client, workspace, project)
        assert row["buffer"] == {"days": 5, "start_date": str(day(5)), "used": None}

        parent = add(project, "Assembly", 1, 4)
        delivery.issues.set([parent])
        assert self.read(session_client, workspace, project)["buffer"]["used"] == 0
        child = add(project, "Doors", 1, 9, parent=parent)
        row = self.read(session_client, workspace, project)
        assert (row["buffer"]["used"], row["state"]) == (3, "open")

        child.target_date = day(15)
        child.save()
        row = self.read(session_client, workspace, project)
        assert (row["buffer"]["used"], row["state"]) == (5, "at_risk")
        # What is done does not take any time
        child.state = State.objects.get(project=project, group="completed")
        child.save()
        assert self.read(session_client, workspace, project)["buffer"]["used"] == 0

    def test_moving_says_how_much_is_left(self, session_client, workspace, project, delivery):
        issue = add(project, "Assembly", 1, 4)
        delivery.issues.set([issue])
        url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issue-dates/"

        def move(end):
            data = {"updates": [{"id": str(issue.id), "target_date": str(day(end))}], "followers": "ask"}
            result = session_client.post(url, data, format="json").json()
            return result["buffers"], [item["days"] for item in result["deliveries"]]

        assert move(9) == ([{"name": "Delivery", "days": 5, "used": 3}], [])
        # Back again needs no message
        assert move(8) == ([], [])
        assert move(15) == ([{"name": "Delivery", "days": 5, "used": 5}], [3])

    def test_only_a_delivery_has_one(self, session_client, workspace, project, delivery):
        url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/milestones/{delivery.id}/"
        response = session_client.patch(url, {"buffer_days": 8}, format="json")
        assert (response.status_code, response.json()["buffer_days"]) == (200, 8)
        assert response.json()["history"][-1]["changes"] == {"buffer_days": {"from": "5", "to": "8"}}
        assert session_client.patch(url, {"kind": "visit"}, format="json").json()["buffer_days"] == 0
        assert session_client.patch(url, {"buffer_days": -1}, format="json").status_code == 400

    def test_used_up_is_yellow(self, session_client, workspace, project, delivery):
        delivery.issues.set([add(project, "Assembly", 1, 12)])
        [row] = session_client.get(f"/api/workspaces/{workspace.slug}/portfolio/").json()["results"]
        assert row["health"]["level"] == "yellow"
        assert [item["kind"] for item in row["health"]["reasons"]] == ["buffer_used"]
