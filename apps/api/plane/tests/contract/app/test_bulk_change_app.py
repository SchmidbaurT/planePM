# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import json
from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.db.models import (
    Issue,
    IssueActivity,
    IssueAssignee,
    IssueRelation,
    ProjectMember,
    State,
    User,
    WorkspaceMember,
)
from plane.schmidbaur.models import IssueExtension, Phase
from plane.tests.factories import ProjectFactory

pytestmark = [
    pytest.mark.contract,
    pytest.mark.django_db(transaction=True),
    pytest.mark.usefixtures("resource_database_guard"),
]


@pytest.fixture(autouse=True)
def activity(mocker):
    mocker.patch("plane.utils.bulk_change.model_activity.delay")
    return mocker.patch("plane.utils.bulk_change.issue_activity.delay")


@pytest.fixture
def project(workspace, create_user):
    project = ProjectFactory(workspace=workspace, name="Container", identifier="CON")
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    State.objects.create(project=project, name="Open", group="unstarted", color="#888", default=True)
    State.objects.create(project=project, name="Busy", group="started", color="#888")
    State.objects.create(project=project, name="Done", group="completed", color="#888")
    return project


@pytest.fixture
def phases(workspace):
    return [
        Phase.objects.create(workspace=workspace, name=name, short_name=name[:2], color="#123456", sort_order=position)
        for position, name in enumerate(["Design", "Paint"])
    ]


@pytest.fixture
def url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/bulk-change/"


def state(project, name):
    return State.objects.get(project=project, name=name)


def add(project, name, **values):
    return Issue.objects.create(project=project, name=name, state=state(project, "Open"), **values)


def join(project, name, role=15, project_role=None):
    user = User.objects.create(email=f"{name}@example.com", username=name, first_name=name)
    WorkspaceMember.objects.create(workspace=project.workspace, member=user, role=role)
    ProjectMember.objects.create(project=project, member=user, role=project_role or role)
    return user


def send(client, url, updates, **extra):
    return client.post(url, {"updates": updates, **extra}, format="json")


def undo(client, url, result):
    return send(
        client,
        url,
        [{"id": item["id"], **item["old"]} for item in result["items"]],
        current=[{key: value for key, value in item.items() if key != "old"} for item in result["items"]],
    )


def phase_of(issue):
    return IssueExtension.objects.filter(issue=issue).values_list("phase_id", flat=True).first()


def assigned(issue):
    return set(IssueAssignee.objects.filter(issue=issue).values_list("assignee_id", flat=True))


class TestChangingSeveral:
    def test_state_priority_and_phase(self, session_client, url, project, phases, activity):
        issues = [add(project, name) for name in "ABC"]
        busy = state(project, "Busy")
        values = {"state_id": str(busy.id), "priority": "high", "phase_id": str(phases[1].id)}
        response = send(session_client, url, [{"id": str(issue.id), **values} for issue in issues])
        assert response.status_code == 200, response.json()
        assert {item["id"] for item in response.json()["items"]} == {str(issue.id) for issue in issues}
        for issue in issues:
            issue.refresh_from_db()
            assert (issue.state_id, issue.priority, phase_of(issue)) == (busy.id, "high", phases[1].id)
        # Each has its own entry in the history, with what it was before
        assert activity.call_count == 3
        call = activity.call_args.kwargs
        assert json.loads(call["requested_data"]) == values
        assert json.loads(call["current_instance"])["priority"] == "none"
        assert call["notification"] is True

    def test_what_is_the_same_already_is_left_alone(self, session_client, url, project, activity):
        first, second = add(project, "A", priority="high"), add(project, "B")
        before = first.updated_at
        response = send(session_client, url, [{"id": str(issue.id), "priority": "high"} for issue in (first, second)])
        assert [item["id"] for item in response.json()["items"]] == [str(second.id)]
        first.refresh_from_db()
        assert first.updated_at == before
        assert activity.call_count == 1

    def test_done_is_100_percent_and_comes_back_when_undone(self, session_client, url, workspace, project):
        issue = add(project, "A")
        issues_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/{issue.id}/"
        IssueExtension.objects.create(issue=issue, progress=60)
        result = send(session_client, url, [{"id": str(issue.id), "state_id": str(state(project, "Done").id)}]).json()
        assert session_client.get(issues_url).json()["progress"] == 100
        issue.refresh_from_db()
        assert issue.completed_at
        assert undo(session_client, url, result).status_code == 200
        assert session_client.get(issues_url).json()["progress"] == 60
        issue.refresh_from_db()
        assert issue.completed_at is None


class TestAssignees:
    def test_adding_keeps_the_ones_that_are_there(self, session_client, url, project):
        anna, ben = join(project, "anna"), join(project, "ben")
        first, second = add(project, "A"), add(project, "B")
        IssueAssignee.objects.create(issue=first, assignee=anna, project=project)
        response = send(
            session_client, url, [{"id": str(issue.id), "add_assignee_ids": [str(ben.id)]} for issue in (first, second)]
        )
        assert response.status_code == 200, response.json()
        assert (assigned(first), assigned(second)) == ({anna.id, ben.id}, {ben.id})
        assert undo(session_client, url, response.json()).status_code == 200
        assert (assigned(first), assigned(second)) == ({anna.id}, set())

    def test_replacing_and_clearing(self, session_client, url, project):
        anna, ben = join(project, "anna"), join(project, "ben")
        issue = add(project, "A")
        IssueAssignee.objects.create(issue=issue, assignee=anna, project=project)
        send(session_client, url, [{"id": str(issue.id), "assignee_ids": [str(ben.id)]}])
        assert assigned(issue) == {ben.id}
        send(session_client, url, [{"id": str(issue.id), "assignee_ids": []}])
        assert assigned(issue) == set()

    def test_someone_who_is_not_in_the_project_is_refused(self, session_client, url, project):
        issue = add(project, "A")
        guest = join(project, "guest", role=5)
        for person in (str(uuid4()), str(guest.id)):
            response = send(session_client, url, [{"id": str(issue.id), "add_assignee_ids": [person]}])
            assert (response.status_code, response.json()["code"]) == (409, "ASSIGNEE_UNAVAILABLE")
        assert assigned(issue) == set()

    def test_only_one_way_at_a_time(self, session_client, url, project, create_user):
        people = [str(create_user.id)]
        update = {"id": str(add(project, "A").id), "assignee_ids": people, "add_assignee_ids": people}
        assert send(session_client, url, [update]).status_code == 400


class TestPhases:
    def test_sub_work_items_take_it_over_and_give_it_back(self, session_client, url, project, phases):
        parent = add(project, "Parent")
        empty, own = add(project, "Empty", parent=parent), add(project, "Own", parent=parent)
        IssueExtension.objects.create(issue=own, phase=phases[0])
        response = send(session_client, url, [{"id": str(parent.id), "phase_id": str(phases[1].id)}])
        assert [phase_of(issue) for issue in (parent, empty, own)] == [phases[1].id, phases[1].id, phases[0].id]
        # The page learns about the ones below as well
        assert {item["id"] for item in response.json()["items"]} == {str(parent.id), str(empty.id)}
        assert undo(session_client, url, response.json()).status_code == 200
        assert [phase_of(issue) for issue in (parent, empty, own)] == [None, None, phases[0].id]

    def test_selected_together_is_in_the_history_once(self, session_client, url, project, phases, activity):
        parent = add(project, "Parent")
        child = add(project, "Child", parent=parent)
        for order in ((parent, child), (child, parent)):
            response = send(
                session_client, url, [{"id": str(issue.id), "phase_id": str(phases[1].id)} for issue in order]
            )
            assert response.status_code == 200
            assert not IssueActivity.objects.filter(field="phase").exists()
            undo(session_client, url, response.json())
        assert activity.call_count == 8


class TestAllOrNothing:
    def test_blocked_work_item_stops_everything(self, session_client, url, workspace, project, activity):
        free, stuck, cause = add(project, "Free"), add(project, "Stuck"), add(project, "Cause")
        issues_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/{stuck.id}/"
        response = session_client.patch(issues_url, {"blocker_issue_ids": [str(cause.id)]}, format="json")
        assert response.status_code == 204, response.json()
        activity.reset_mock()
        busy = str(state(project, "Busy").id)
        response = send(session_client, url, [{"id": str(issue.id), "state_id": busy} for issue in (free, stuck)])
        assert response.status_code == 409
        assert response.json() == {"code": "BLOCKING_ACTIVE", "issue_id": str(stuck.id), "name": "Stuck"}
        free.refresh_from_db()
        assert free.state.name == "Open"
        assert activity.call_count == 0

    def test_finishing_releases_others_for_good(self, session_client, url, workspace, project):
        stuck, cause = add(project, "Stuck"), add(project, "Cause")
        issues_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/{stuck.id}/"
        session_client.patch(issues_url, {"blocker_issue_ids": [str(cause.id)]}, format="json")
        response = send(session_client, url, [{"id": str(cause.id), "state_id": str(state(project, "Done").id)}])
        assert response.status_code == 200
        assert response.json()["can_undo"] is False
        assert {item["id"] for item in response.json()["items"]} == {str(stuck.id), str(cause.id)}
        assert not IssueRelation.objects.filter(relation_type="blocked_by").exists()

    def test_blocked_needs_a_reason(self, session_client, url, project):
        blocked = State.objects.create(project=project, name="Blocked", group="started", color="#888", is_blocked=True)
        response = send(session_client, url, [{"id": str(add(project, "A").id), "state_id": str(blocked.id)}])
        assert (response.status_code, response.json()["code"]) == (409, "BLOCKING_REQUIRED")

    def test_values_of_another_project(self, session_client, url, workspace, project, create_user):
        other = ProjectFactory(workspace=workspace, name="Other", identifier="OTH")
        foreign_state = State.objects.create(project=other, name="Open", group="unstarted", color="#888")
        foreign = Issue.objects.create(project=other, name="Foreign", state=foreign_state)
        own = add(project, "Own")
        response = send(session_client, url, [{"id": str(issue.id), "priority": "low"} for issue in (own, foreign)])
        assert (response.status_code, response.json()["code"]) == (409, "NOT_FOUND")
        response = send(session_client, url, [{"id": str(own.id), "state_id": str(foreign_state.id)}])
        assert (response.status_code, response.json()["code"]) == (409, "INVALID")
        own.refresh_from_db()
        assert own.priority == "none"

    def test_undo_does_not_overwrite_someone_else(self, session_client, url, project):
        first, second = add(project, "A"), add(project, "B")
        result = send(
            session_client, url, [{"id": str(issue.id), "priority": "high"} for issue in (first, second)]
        ).json()
        assert result["can_undo"] is True
        Issue.objects.filter(pk=second.pk).update(priority="urgent")
        response = undo(session_client, url, result)
        assert (response.status_code, response.json()["code"]) == (409, "CHANGED_MEANWHILE")
        first.refresh_from_db()
        assert first.priority == "high"


class TestInput:
    def test_invalid(self, session_client, url, project):
        issue = str(add(project, "A").id)
        for updates in (
            [],
            [{"id": issue}],
            [{"id": issue, "priority": "very high"}],
            [{"id": issue, "priority": "low"}, {"id": issue, "priority": "high"}],
            [{"id": str(uuid4()), "priority": "low"} for _ in range(501)],
        ):
            assert send(session_client, url, updates).status_code == 400

    def test_who_may(self, url, project):
        issue = add(project, "A")
        for role, expected in ((20, 200), (15, 200), (5, 403)):
            client = APIClient()
            client.force_authenticate(user=join(project, f"role{role}", role=role))
            response = send(client, url, [{"id": str(issue.id), "priority": "low" if role == 20 else "high"}])
            assert response.status_code == expected
        stranger = APIClient()
        stranger.force_authenticate(user=User.objects.create(email="x@example.com", username="x"))
        assert send(stranger, url, [{"id": str(issue.id), "priority": "low"}]).status_code == 403

    def test_archived_work_items_cannot_be_changed(self, session_client, url, project):
        issue = add(project, "A", archived_at="2027-01-01")
        response = send(session_client, url, [{"id": str(issue.id), "priority": "low"}])
        assert response.json()["code"] == "NOT_FOUND"
