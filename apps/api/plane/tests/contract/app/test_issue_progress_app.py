# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import json
from datetime import date, timedelta
from importlib import import_module

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from plane.bgtasks.issue_activities_task import issue_activity
from plane.db.models import Issue, IssueActivity, ProjectMember, State, User, WorkspaceMember
from plane.schmidbaur.models import IssueExtension
from plane.tests.factories import ProjectFactory
from plane.utils.issue_blocking import set_blockers
from plane.utils.progress import read_progress

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

START = date(2026, 3, 2)


class Board:
    """A project with the usual states and short ways to fill and read it."""

    def __init__(self, workspace, user, client, identifier="PROG"):
        self.client = client
        self.project = ProjectFactory(workspace=workspace, name=f"Progress {identifier}", identifier=identifier)
        ProjectMember.objects.get_or_create(project=self.project, member=user, defaults={"role": 20})
        self.states = {
            group: State.objects.create(project=self.project, name=group, group=group, color="#888", sequence=sequence)
            for sequence, group in enumerate(["backlog", "unstarted", "started", "completed", "cancelled"], 1)
        }
        self.url = f"/api/workspaces/{workspace.slug}/projects/{self.project.id}/issues/"
        self.portfolio_url = f"/api/workspaces/{workspace.slug}/portfolio/"

    def add(self, name="Task", days=None, group="unstarted", parent=None, progress=None):
        issue = Issue.objects.create(
            project=self.project,
            name=name,
            state=self.states[group],
            parent=parent,
            start_date=START if days else None,
            target_date=START + timedelta(days=days - 1) if days else None,
        )
        if progress is not None:
            IssueExtension.objects.create(issue=issue, progress=progress)
        return issue

    def patch(self, issue, **data):
        return self.client.patch(f"{self.url}{issue.id}/", data, format="json")

    def move(self, issue, group):
        response = self.patch(issue, state_id=str(self.states[group].id))
        assert response.status_code == 204, response.content

    def shown(self, issue):
        """The value in the detail view, which has to be the one in the list."""
        detail = self.client.get(f"{self.url}{issue.id}/").json()
        rows = {row["id"]: row for row in self.client.get(self.url).json()["results"]}
        assert rows[str(issue.id)]["progress"] == detail["progress"]
        assert rows[str(issue.id)]["is_progress_calculated"] == detail["is_progress_calculated"]
        return detail["progress"]

    def portfolio(self):
        response = self.client.get(self.portfolio_url)
        assert response.status_code == 200, response.content
        return next(row for row in response.json()["results"] if row["id"] == str(self.project.id))


@pytest.fixture
def board(workspace, create_user, session_client):
    return Board(workspace, create_user, session_client)


class TestOwnValue:
    def test_starts_at_zero_and_takes_steps_of_five(self, board):
        issue = board.add(group="started")
        assert board.shown(issue) == 0
        assert board.patch(issue, progress=45).status_code == 204
        assert board.shown(issue) == 45
        for wrong in (42, -5, 105, "x"):
            assert board.patch(issue, progress=wrong).status_code == 400
        assert board.shown(issue) == 45

    def test_done_is_always_100_and_reopening_brings_the_value_back(self, board):
        issue = board.add(group="started", progress=40)
        board.move(issue, "completed")
        assert board.shown(issue) == 100
        response = board.patch(issue, progress=60)
        assert response.status_code == 400
        assert "PROGRESS_COMPLETED" in str(response.json())
        board.move(issue, "started")
        assert board.shown(issue) == 40

    def test_a_form_that_sends_the_shown_value_back_changes_nothing(self, board):
        issue = board.add(group="started", progress=40)
        board.move(issue, "completed")
        response = board.patch(issue, progress=100, state_id=str(board.states["started"].id), name="Renamed")
        assert response.status_code == 204
        assert board.shown(issue) == 40

    def test_reopening_with_a_new_value(self, board):
        issue = board.add(group="completed", progress=40)
        assert board.patch(issue, progress=70, state_id=str(board.states["started"].id)).status_code == 204
        assert board.shown(issue) == 70

    @pytest.mark.parametrize("group", ["backlog", "unstarted"])
    def test_first_progress_starts_the_work(self, board, group):
        State.objects.create(
            project=board.project, name="Blocked", group="started", color="#888", sequence=0.5, is_blocked=True
        )
        issue = board.add(group=group)
        assert board.patch(issue, progress=0).status_code == 204
        issue.refresh_from_db()
        assert issue.state == board.states[group]
        assert board.patch(issue, progress=5).status_code == 204
        issue.refresh_from_db()
        assert issue.state == board.states["started"]
        # Going back to zero is a correction of the value, not of the state
        assert board.patch(issue, progress=0).status_code == 204
        issue.refresh_from_db()
        assert issue.state == board.states["started"]

    def test_full_progress_does_not_finish_the_work_item(self, board):
        issue = board.add(group="started")
        assert board.patch(issue, progress=100).status_code == 204
        issue.refresh_from_db()
        assert issue.state.group == "started"
        assert board.shown(issue) == 100

    def test_blocked_stays_blocked(self, board, create_user):
        cause = board.add("Cause", group="started")
        issue = set_blockers(board.add("Blocked", group="started"), [cause.id], create_user)
        assert issue.state.is_blocked
        assert board.patch(issue, progress=30).status_code == 204
        issue.refresh_from_db()
        assert issue.state.is_blocked
        assert board.shown(issue) == 30

    def test_new_work_item_with_progress(self, board):
        data = {"name": "New", "progress": 20, "state_id": str(board.states["unstarted"].id)}
        response = board.client.post(board.url, data, format="json")
        assert response.status_code == 201, response.content
        assert response.json()["progress"] == 20
        assert response.json()["state_id"] == str(board.states["started"].id)


class TestCalculatedValue:
    def test_nine_of_ten_days_are_90_percent(self, board):
        parent = board.add("Parent", days=10)
        long = board.add("Nine days", days=9, parent=parent)
        board.add("One day", days=1, parent=parent)
        assert board.shown(parent) == 0
        board.move(long, "completed")
        assert board.shown(parent) == 90

    def test_partial_progress_counts_by_duration(self, board):
        parent = board.add("Parent")
        board.add("Nine days", days=9, parent=parent, group="started", progress=50)
        board.add("One day", days=1, parent=parent)
        assert board.shown(parent) == 45

    def test_three_levels(self, board):
        top = board.add("Top")
        middle = board.add("Middle", days=8, parent=top)
        board.add("Middle done", days=2, parent=top, group="completed")
        board.add("Bottom a", days=3, parent=middle, group="completed")
        board.add("Bottom b", days=1, parent=middle)
        assert board.shown(middle) == 75
        assert board.shown(top) == 80

    def test_without_dates_a_part_counts_as_one_day(self, board):
        parent = board.add("Parent")
        board.add("No dates", parent=parent, group="completed")
        board.add("Three days", days=3, parent=parent)
        half = board.add("Only a start", days=5, parent=parent)
        Issue.objects.filter(pk=half.pk).update(target_date=None)
        assert board.shown(parent) == 20

    def test_cancelled_and_deleted_parts_do_not_count_archived_ones_do(self, board):
        parent = board.add("Parent", progress=35, group="started")
        board.add("Cancelled", days=20, parent=parent, group="cancelled")
        assert board.shown(parent) == 35
        archived = board.add("Archived", days=1, parent=parent, group="completed")
        Issue.objects.filter(pk=archived.pk).update(archived_at=date(2026, 4, 1))
        deleted = board.add("Deleted", days=20, parent=parent)
        Issue.objects.filter(pk=deleted.pk).update(deleted_at="2026-04-01T00:00:00Z")
        board.add("Open", days=1, parent=parent)
        assert board.shown(parent) == 50

    def test_finished_parent_is_100(self, board):
        parent = board.add("Parent", group="completed")
        board.add("Open", days=4, parent=parent)
        assert board.shown(parent) == 100

    def test_100_only_when_everything_is_done(self, board):
        parent = board.add("Parent")
        board.add("Long", days=500, parent=parent, group="completed")
        rest = board.add("Short", days=1, parent=parent)
        assert board.shown(parent) == 99
        board.move(rest, "completed")
        assert board.shown(parent) == 100

    def test_cannot_be_entered(self, board):
        parent = board.add("Parent", group="started")
        board.add("Part", parent=parent)
        response = board.patch(parent, progress=50)
        assert response.status_code == 400
        assert "PROGRESS_CALCULATED" in str(response.json())
        assert not IssueExtension.objects.filter(issue=parent).exists()

    def test_editing_a_parent_with_an_uneven_value(self, board):
        parent = board.add("Parent", group="started")
        for group in ("completed", "unstarted", "unstarted"):
            board.add(parent=parent, group=group)
        assert board.shown(parent) == 33
        assert board.patch(parent, progress=33, name="Renamed").status_code == 204

    def test_parent_that_is_its_own_ancestor_does_not_hang(self, board):
        first, second = board.add("First"), board.add("Second")
        Issue.objects.filter(pk=first.pk).update(parent=second)
        Issue.objects.filter(pk=second.pk).update(parent=first)
        assert read_progress(first) == 0


class TestHistory:
    def run(self, issue, user, requested, current):
        issue_activity(
            type="issue.activity.updated",
            requested_data=json.dumps(requested),
            current_instance=json.dumps(current),
            issue_id=str(issue.id),
            actor_id=str(user.id),
            project_id=str(issue.project_id),
            epoch=1,
        )

    def test_old_and_new_value_are_recorded(self, board, create_user):
        issue = board.add(group="started")
        self.run(issue, create_user, {"progress": 55}, {"progress": 40})
        self.run(issue, create_user, {"progress": 55}, {"progress": 55})
        entry = IssueActivity.objects.get(issue=issue, field="progress")
        assert (entry.old_value, entry.new_value) == ("40", "55")

    def test_change_reports_progress_and_the_state_it_started(self, board, mocker):
        delay = mocker.patch("plane.app.views.issue.base.issue_activity.delay")
        issue = board.add(group="unstarted")
        assert board.patch(issue, progress=10).status_code == 204
        call = delay.call_args.kwargs
        assert json.loads(call["requested_data"]) == {"progress": 10, "state_id": str(board.states["started"].id)}
        current = json.loads(call["current_instance"])
        assert (current["progress"], current["state_id"]) == (0, str(board.states["unstarted"].id))


class TestLists:
    def test_no_query_per_work_item(self, board):
        def count():
            with CaptureQueriesContext(connection) as queries:
                assert board.client.get(board.url).status_code == 200
            return len(queries)

        parent = board.add("Parent")
        board.add(parent=parent, days=2)
        count()
        few = count()
        for number in range(100):
            board.add(f"Task {number}", days=number % 7 + 1, parent=parent if number % 2 else None)
        assert count() == few

    def test_sort_and_filter(self, board):
        values = {name: board.add(name, group="started", progress=progress) for name, progress in (("b", 60), ("a", 5))}
        values["d"] = board.add("d", group="completed")
        values["z"] = board.add("z")

        def names(**params):
            response = board.client.get(board.url, params)
            assert response.status_code == 200, response.content
            return [row["name"] for row in response.json()["results"]]

        assert names(order_by="progress") == ["z", "a", "b", "d"]
        assert names(order_by="-progress") == ["d", "b", "a", "z"]

        def group(*groups):
            return sorted(names(filters=json.dumps({"progress_group__in": ",".join(groups)})))

        assert group("not_started") == ["z"]
        assert group("in_progress") == ["a", "b"]
        assert group("completed", "not_started") == ["d", "z"]

    def test_grouped_list_sorted_by_progress(self, board):
        board.add("low", group="started", progress=5)
        board.add("high", group="started", progress=90)
        response = board.client.get(board.url, {"group_by": "state_id", "order_by": "-progress"})
        assert response.status_code == 200, response.content
        rows = response.json()["results"][str(board.states["started"].id)]["results"]
        assert [(row["name"], row["progress"]) for row in rows] == [("high", 90), ("low", 5)]

    def test_sub_work_items(self, board):
        parent = board.add("Parent")
        board.add("Part", parent=parent, group="started", progress=25)
        rows = board.client.get(f"{board.url}{parent.id}/sub-issues/").json()["sub_issues"]
        assert [(row["progress"], row["is_progress_calculated"]) for row in rows] == [(25, False)]

    def test_workspace_list(self, board, workspace):
        board.add("Part", group="started", progress=25)
        response = board.client.get(f"/api/workspaces/{workspace.slug}/issues/", {"order_by": "progress"})
        assert response.status_code == 200, response.content
        assert [row["progress"] for row in response.json()["results"]] == [25]


class TestProject:
    def test_overview_follows_the_top_level_by_duration(self, board):
        parent = board.add("Parent", days=30)
        board.add("Part", days=9, parent=parent, group="completed")
        board.add("Part", days=1, parent=parent)
        board.add("Alone", days=10, group="started", progress=10)
        board.add("Cancelled", days=100, group="cancelled")
        row = board.portfolio()
        # (30 days * 90 % + 10 days * 10 %) / 40 days
        assert row["progress"] == 70
        assert (row["completed"], row["total"]) == (1, 4)

    def test_archiving_does_not_set_the_project_back(self, board):
        done = board.add("Done", days=3, group="completed")
        board.add("Open", days=1)
        assert board.portfolio()["progress"] == 75
        Issue.objects.filter(pk=done.pk).update(archived_at=date(2026, 4, 1))
        assert board.portfolio()["progress"] == 75

    def test_total_over_all_projects(self, board, workspace, create_user, session_client):
        board.add("Done", days=3, group="completed")
        other = Board(workspace, create_user, session_client, identifier="OTHER")
        other.add("Open", days=1)
        assert session_client.get(board.portfolio_url).json()["metrics"]["progress"] == 75

    def test_empty_project_has_no_progress(self, board):
        assert board.portfolio()["progress"] is None

    def test_restricted_guest_sees_the_progress_of_own_work_items(self, board, workspace, api_client):
        guest = User.objects.create(email="guest-progress@plane.so", username="guest-progress")
        WorkspaceMember.objects.create(workspace=workspace, member=guest, role=5)
        ProjectMember.objects.create(project=board.project, member=guest, role=5)
        parent = board.add("Hidden", days=50)
        own = board.add("Own", parent=parent, group="started", progress=40)
        Issue.objects.filter(pk=own.pk).update(created_by=guest)
        api_client.force_authenticate(user=guest)
        board.client = api_client
        assert board.portfolio()["progress"] == 40


class TestPublicApi:
    def test_read_and_write(self, board, workspace, api_key_client):
        url = f"/api/v1/workspaces/{workspace.slug}/projects/{board.project.id}/work-items/"
        issue = board.add()
        response = api_key_client.patch(f"{url}{issue.id}/", {"progress": 35}, format="json")
        assert response.status_code == 200, response.content
        assert response.json()["progress"] == 35
        assert response.json()["state"] == str(board.states["started"].id)
        assert api_key_client.patch(f"{url}{issue.id}/", {"progress": 36}, format="json").status_code == 400
        board.add("Last", group="completed")
        rows = api_key_client.get(url, {"order_by": "-progress"}).json()["results"]
        assert [row["progress"] for row in rows] == [100, 35]
        assert api_key_client.get(f"{url}{issue.id}/").json()["progress"] == 35


def test_deleting_for_good_works_without_knowing_the_table(board):
    """An older version of the app has no idea of our table and must still be able to delete."""
    migration = import_module("plane.schmidbaur.migrations.0001_issue_progress")
    issue = board.add(progress=40)
    with connection.cursor() as cursor:
        cursor.execute(migration.FOREIGN_KEY)
        cursor.execute("DELETE FROM issue_sequences WHERE issue_id = %s", [str(issue.id)])
        cursor.execute("DELETE FROM issues WHERE id = %s", [str(issue.id)])
    assert not IssueExtension.objects.filter(pk=issue.pk).exists()
