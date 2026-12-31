# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date, timedelta
from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.bgtasks.issue_activities_task import issue_activity
from plane.db.models import (
    Issue,
    IssueActivity,
    IssueRelation,
    IssueResourceRequirement,
    ProjectMember,
    ProjectMilestone,
    State,
    User,
    WorkspaceMember,
    WorkspaceResource,
)
from plane.schmidbaur.models import MilestoneExtension, ProjectExtension
from plane.tests.factories import ProjectFactory
from plane.utils.issue_blocking import set_blockers

pytestmark = [
    pytest.mark.contract,
    pytest.mark.django_db(transaction=True),
    pytest.mark.usefixtures("resource_database_guard"),
]


def day(number):
    """Days of March 2027, the 1st is a Monday."""
    return date(2027, 3, number)


@pytest.fixture(autouse=True)
def tasks(mocker):
    mocker.patch("plane.utils.date_changes.model_activity.delay")
    return mocker.patch("plane.utils.date_changes.issue_activity.delay")


def make_project(workspace, user, name, identifier):
    project = ProjectFactory(workspace=workspace, name=name, identifier=identifier)
    ProjectMember.objects.get_or_create(project=project, member=user, defaults={"role": 20})
    for group in ("unstarted", "started", "completed"):
        State.objects.create(project=project, name=group, group=group, color="#888")
    return project


@pytest.fixture
def project(workspace, create_user):
    return make_project(workspace, create_user, "Scheduling", "SCHED")


@pytest.fixture
def url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/issue-dates/"


def add(project, name, start, end, group="unstarted", **values):
    return Issue.objects.create(
        project=project,
        name=name,
        start_date=day(start),
        target_date=day(end),
        state=project.project_state.get(group=group, is_blocked=False),
        **values,
    )


def link(source, target, relation_type="finish_to_start"):
    return IssueRelation.objects.create(
        project=source.project, issue=source, related_issue=target, relation_type=relation_type
    )


@pytest.fixture
def chain(project):
    issues = [add(project, name, start, end) for name, start, end in (("A", 1, 2), ("B", 3, 4), ("C", 5, 5))]
    issues.append(add(project, "D", 8, 10))
    for source, target in zip(issues, issues[1:]):
        link(source, target)
    return issues


def dates(*issues):
    rows = {issue.id: issue for issue in Issue.objects.filter(id__in=[issue.id for issue in issues])}
    return [(rows[issue.id].start_date.day, rows[issue.id].target_date.day) for issue in issues]


def move(client, url, issue, start, end, **values):
    update = {"id": str(issue.id), "start_date": str(day(start)), "target_date": str(day(end))}
    return client.post(url, {"updates": [update], **values}, format="json")


def expected(preview):
    return [{key: row[key] for key in ("id", "start_date", "target_date")} for row in preview["changes"]]


class TestFollowers:
    def test_preview_shows_everything_and_changes_nothing(self, session_client, url, chain, tasks):
        response = move(session_client, url, chain[0], 3, 4, followers="ask")
        assert response.status_code == 200, response.data
        assert response.data["saved"] is False
        assert [(row["name"], row["start_date"], row["because"]) for row in response.data["changes"]] == [
            ("B", day(5), "A"),
            ("C", day(9), "B"),
            ("D", day(10), "C"),
        ]
        assert response.data["resource_conflict_alone"] is None
        assert dates(*chain) == [(1, 2), (3, 4), (5, 5), (8, 10)]
        assert not tasks.called

    def test_all_of_them_move_and_undo_brings_them_back(self, session_client, url, chain, tasks):
        preview = move(session_client, url, chain[0], 3, 4, followers="ask").data
        response = move(session_client, url, chain[0], 3, 4, followers="all", expected=expected(preview))
        assert response.status_code == 200, response.data
        assert response.data["saved"] is True
        assert dates(*chain) == [(3, 4), (5, 8), (9, 9), (10, 12)]
        assert tasks.call_count == 4

        items = response.data["items"]
        undo = {
            "updates": [
                {"id": row["id"], "start_date": row["old_start_date"], "target_date": row["old_target_date"]}
                for row in items
            ],
            "current": [{key: row[key] for key in ("id", "start_date", "target_date")} for row in items],
        }
        assert session_client.post(url, undo, format="json").status_code == 200
        assert dates(*chain) == [(1, 2), (3, 4), (5, 5), (8, 10)]
        # A second time there is nothing left to undo
        response = session_client.post(url, undo, format="json")
        assert response.status_code == 409
        assert response.data["code"] == "SCHEDULE_CHANGED"

    def test_changes_by_someone_else_are_shown_first(self, session_client, url, chain):
        preview = move(session_client, url, chain[0], 3, 4, followers="ask").data
        Issue.objects.filter(pk=chain[1].pk).update(target_date=day(5))
        response = move(session_client, url, chain[0], 3, 4, followers="all", expected=expected(preview))
        assert response.status_code == 409
        assert response.data["preview"]["changes"][0]["target_date"] == day(9)
        assert dates(chain[0]) == [(1, 2)]

    def test_only_this_one(self, session_client, url, chain):
        response = move(session_client, url, chain[0], 3, 4, followers="none")
        assert response.data["saved"] is True
        assert dates(*chain) == [(3, 4), (3, 4), (5, 5), (8, 10)]
        assert response.data["conflicts"] == [
            {
                "relation_type": "finish_to_start",
                "source_id": str(chain[0].id),
                "source_name": "A",
                "target_id": str(chain[1].id),
                "target_name": "B",
                "days": 1,
                "buffer_days": 0,
            }
        ]

    def test_nothing_follows(self, session_client, url, chain):
        response = move(session_client, url, chain[3], 9, 11, followers="ask")
        assert response.data["saved"] is True
        assert dates(chain[3]) == [(9, 11)]

    def test_old_clients_still_only_move_what_they_send(self, session_client, url, chain):
        assert move(session_client, url, chain[0], 3, 4).status_code == 200
        assert dates(*chain)[1] == (3, 4)

    @pytest.mark.parametrize("mode, moves", [("move", True), ("warn", False)])
    def test_setting_of_the_project(self, session_client, workspace, project, url, chain, mode, moves):
        settings = f"/api/workspaces/{workspace.slug}/projects/{project.id}/planning-settings/"
        assert session_client.get(settings).data == {"date_change": "ask"}
        assert session_client.patch(settings, {"date_change": mode}, format="json").status_code == 200
        response = move(session_client, url, chain[0], 3, 4, followers="ask")
        assert response.data["saved"] is True
        assert len(response.data["changes"]) == (3 if moves else 0)
        assert dates(chain[1]) == [(5, 8) if moves else (3, 4)]

    def test_only_admins_change_the_setting(self, workspace, project):
        user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
        WorkspaceMember.objects.create(workspace=workspace, member=user, role=15)
        ProjectMember.objects.create(project=project, member=user, role=15)
        client = APIClient()
        client.force_authenticate(user=user)
        settings = f"/api/workspaces/{workspace.slug}/projects/{project.id}/planning-settings/"
        assert client.get(settings).status_code == 200
        assert client.patch(settings, {"date_change": "move"}, format="json").status_code == 403
        assert not ProjectExtension.objects.exists()

    def test_work_that_has_begun_stays(self, session_client, project, url):
        today = date.today()
        source = add(project, "A", 1, 2)
        begun = add(project, "B", 3, 4, "started")
        Issue.objects.filter(pk=begun.pk).update(start_date=today, target_date=today + timedelta(days=400))
        Issue.objects.filter(pk=source.pk).update(
            start_date=today - timedelta(days=9), target_date=today - timedelta(days=5)
        )
        link(source, begun)
        update = {"id": str(source.id), "target_date": str(today + timedelta(days=5))}
        response = session_client.post(url, {"updates": [update], "followers": "ask"}, format="json")
        assert response.data["saved"] is True
        assert response.data["conflicts"][0]["days"] == 5

    def test_other_projects_are_only_reported(self, session_client, workspace, create_user, project, url):
        seen = make_project(workspace, create_user, "Seen", "SEEN")
        hidden = make_project(workspace, create_user, "Hidden", "HIDDEN")
        source = add(project, "A", 1, 2)
        others = [add(seen, "Visible task", 3, 3), add(hidden, "Secret task", 3, 3)]
        for other in others:
            link(source, other)
        ProjectMember.objects.filter(project=hidden).delete()
        response = move(session_client, url, source, 1, 4, followers="ask")
        assert response.data["saved"] is True
        assert {row["target_name"] for row in response.data["conflicts"]} == {"Visible task", None}
        assert "Secret task" not in str(response.data)
        assert dates(*others) == [(3, 3), (3, 3)]

    def test_history_says_why(self, session_client, url, chain, tasks):
        preview = move(session_client, url, chain[0], 3, 4, followers="ask").data
        move(session_client, url, chain[0], 3, 4, followers="all", expected=expected(preview))
        for call in tasks.call_args_list:
            issue_activity(**call.kwargs)
        reasons = IssueActivity.objects.filter(field="moved_by").values_list("issue__name", "new_value")
        assert sorted(reasons) == [("B", "A"), ("C", "B"), ("D", "C")]

    def test_delivery_date_is_checked(self, session_client, workspace, project, create_user, url, chain):
        milestone = ProjectMilestone.objects.create(
            workspace=workspace,
            project=project,
            name="Delivery",
            target_date=day(11),
            original_target_date=day(11),
            owner=create_user,
        )
        MilestoneExtension.objects.create(milestone=milestone, kind="delivery")
        response = move(session_client, url, chain[0], 3, 4, followers="ask")
        assert response.data["deliveries"] == [{"name": "Delivery", "target_date": day(11), "days": 1}]
        milestone.refresh_from_db()
        assert milestone.target_date == day(11)

    def test_wrong_input(self, session_client, url, chain):
        assert move(session_client, url, chain[0], 4, 3, followers="ask").status_code == 400
        assert session_client.post(url, {"updates": [{"id": str(uuid4())}]}, format="json").status_code == 400


class TestResources:
    @pytest.fixture
    def booked(self, workspace, project, chain):
        """B needs the paint booth, which someone else has on the 8th."""
        booth = WorkspaceResource.objects.create(workspace=workspace, name="Booth")
        other = add(project, "Other", 8, 8)
        for issue in (chain[1], other):
            IssueResourceRequirement.objects.create(
                issue=issue, project=project, workspace=workspace, resource=booth, allocation_percent=100
            )
        return booth

    def test_conflict_is_shown_before_saving(self, session_client, url, chain, booked):
        preview = move(session_client, url, chain[0], 3, 4, followers="ask")
        assert preview.status_code == 200, preview.data
        assert preview.data["resource_conflict"]["code"] == "RESOURCE_CAPACITY_EXCEEDED"
        assert preview.data["resource_conflict"]["resource_id"] == str(booked.id)
        assert preview.data["resource_conflict_alone"] is None
        response = move(session_client, url, chain[0], 3, 4, followers="all", expected=expected(preview.data))
        assert response.data["saved"] is False
        assert dates(*chain) == [(1, 2), (3, 4), (5, 5), (8, 10)]
        assert move(session_client, url, chain[0], 3, 4, followers="none").data["saved"] is True

    def test_only_this_one_can_be_what_does_not_fit(self, session_client, workspace, project, url, chain, booked):
        # A gets the booth too. Alone it would run into B, together with B it fits
        IssueResourceRequirement.objects.filter(issue__name="Other").delete(soft=False)
        IssueResourceRequirement.objects.create(
            issue=chain[0], project=project, workspace=workspace, resource=booked, allocation_percent=100
        )
        preview = move(session_client, url, chain[0], 2, 3, followers="ask").data
        assert preview["resource_conflict"] is None
        assert preview["resource_conflict_alone"]["date"] == "2027-03-03"
        assert move(session_client, url, chain[0], 2, 3, followers="none").status_code == 409
        response = move(session_client, url, chain[0], 2, 3, followers="all", expected=expected(preview))
        assert response.data["saved"] is True

    def test_moving_at_once_stops_and_asks(self, session_client, project, url, chain, booked):
        ProjectExtension.objects.create(project=project, date_change="move")
        response = move(session_client, url, chain[0], 3, 4, followers="ask")
        assert response.data["saved"] is False
        assert response.data["resource_conflict"]
        assert dates(*chain) == [(1, 2), (3, 4), (5, 5), (8, 10)]


class TestRelations:
    def test_done_work_items_are_no_conflict(self, session_client, workspace, project):
        source, target = add(project, "A", 1, 4), add(project, "B", 4, 5)
        link(source, target)
        url = f"/api/workspaces/{workspace.slug}/timeline-relations/?issue_ids={target.id}"
        edge = session_client.get(url).data["results"][0]
        assert (edge["date_conflict"], edge["is_active"]) == (True, True)
        Issue.objects.filter(pk=source.pk).update(state=project.project_state.get(group="completed"))
        edge = session_client.get(url).data["results"][0]
        assert (edge["date_conflict"], edge["is_active"]) == (False, False)

    def test_planning_relation_stays_when_the_predecessor_is_done(self, session_client, workspace, project):
        source, target = add(project, "A", 1, 2), add(project, "B", 3, 4)
        link(source, target)
        url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/{source.id}/"
        for group in ("completed", "unstarted"):
            state = project.project_state.get(group=group)
            assert session_client.patch(url, {"state_id": str(state.id)}, format="json").status_code == 204
            assert IssueRelation.objects.filter(relation_type="finish_to_start").count() == 1
            target.refresh_from_db()
            assert target.state.group == "unstarted"

    def test_blockers_become_a_planned_order(self, session_client, workspace, project, create_user):
        source, other = add(project, "A", 1, 2), add(project, "X", 1, 2)
        target = add(project, "B", 3, 4, "started")
        set_blockers(target, [source.id, other.id], create_user)
        url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/convert-blockers/"
        ids = {row.related_issue_id: str(row.id) for row in IssueRelation.objects.filter(relation_type="blocked_by")}
        assert session_client.post(url, {"relation_ids": [ids[source.id]]}, format="json").data == {"converted": 1}
        target.refresh_from_db()
        assert target.state.is_blocked
        assert session_client.post(url, {"relation_ids": [ids[other.id]]}, format="json").status_code == 200
        target.refresh_from_db()
        assert target.state.group == "started" and not target.state.is_blocked
        assert set(
            IssueRelation.objects.filter(relation_type="finish_to_start", related_issue=target).values_list(
                "issue__name", flat=True
            )
        ) == {"A", "X"}
        # Someone else was faster
        assert session_client.post(url, {"relation_ids": [ids[other.id]]}, format="json").status_code == 400


class TestMilestoneKinds:
    @pytest.fixture
    def milestones(self, workspace, project):
        return f"/api/workspaces/{workspace.slug}/projects/{project.id}/milestones/"

    def test_kind_and_last_day(self, session_client, milestones, create_user):
        data = {"name": "Handover", "target_date": "2027-03-10", "owner_id": str(create_user.id)}
        plain = session_client.post(milestones, data, format="json")
        assert (plain.data["kind"], plain.data["end_date"]) == ("standard", None)
        response = session_client.post(
            milestones, {**data, "kind": "commissioning", "end_date": "2027-03-12"}, format="json"
        )
        assert response.status_code == 201, response.data
        assert response.data["end_date"] == day(12)
        one = f"{milestones}{response.data['id']}/"
        assert session_client.patch(one, {"end_date": "2027-03-09"}, format="json").status_code == 400
        # A delivery is on one day
        response = session_client.patch(one, {"kind": "delivery"}, format="json")
        assert (response.data["kind"], response.data["end_date"]) == ("delivery", None)
        assert response.data["history"][-1]["changes"]["kind"] == {"from": "commissioning", "to": "delivery"}
        assert session_client.patch(one, {"kind": "party"}, format="json").status_code == 400

    def test_milestones_from_before_are_ordinary_ones(
        self, session_client, workspace, project, milestones, create_user
    ):
        ProjectMilestone.objects.create(
            workspace=workspace,
            project=project,
            name="Old one",
            target_date=day(1),
            original_target_date=day(1),
            owner=create_user,
        )
        assert session_client.get(milestones).data[0]["kind"] == "standard"
