# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date
from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.db.models import Issue, IssueRelation, ProjectMember, State, User, Workspace, WorkspaceMember
from plane.schmidbaur.models import CalendarEntry
from plane.tests.factories import ProjectFactory
from plane.utils.work_calendar import HOLIDAYS, get_days_off

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture
def url(workspace):
    return f"/api/workspaces/{workspace.slug}/calendar/"


def client_with_role(workspace, role):
    user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def test_holidays_of_a_year():
    assert [get_date(2027) for _, get_date in HOLIDAYS.values()] == [
        date(2027, 1, 1),
        date(2027, 1, 6),
        date(2027, 3, 26),
        date(2027, 3, 29),
        date(2027, 5, 1),
        date(2027, 5, 6),
        date(2027, 5, 17),
        date(2027, 5, 27),
        date(2027, 8, 15),
        date(2027, 10, 3),
        date(2027, 11, 1),
        date(2027, 12, 25),
        date(2027, 12, 26),
    ]


class TestHolidays:
    def test_all_are_there_from_the_start(self, session_client, url):
        holidays = session_client.get(url).json()["holidays"]
        assert len(holidays) == 13
        assert all(holiday["is_active"] for holiday in holidays)
        assert {day[:4] for day in holidays[0]["dates"]} >= {"2026", "2027", "2030"}

    def test_switch_off_and_on(self, session_client, url, workspace):
        day = date(2028, 8, 15)
        assert day in get_days_off(workspace.id, date(2027, 1, 1))
        for is_active in (False, False, True):
            response = session_client.patch(f"{url}holidays/assumption/", {"is_active": is_active}, format="json")
            assert response.status_code == 204, response.content
            assert (day in get_days_off(workspace.id, date(2027, 1, 1))) is is_active
            state = {holiday["key"]: holiday["is_active"] for holiday in session_client.get(url).json()["holidays"]}
            assert state.pop("assumption") is is_active
            assert all(state.values())

    def test_wrong_input(self, session_client, url):
        assert session_client.patch(f"{url}holidays/unknown/", {"is_active": True}, format="json").status_code == 404
        assert session_client.patch(f"{url}holidays/epiphany/", {}, format="json").status_code == 400


class TestEntries:
    DATA = {"name": "Company vacation", "start_date": "2027-08-09", "end_date": "2027-08-20"}

    def test_create_change_and_delete(self, session_client, url, workspace):
        response = session_client.post(f"{url}entries/", self.DATA, format="json")
        assert response.status_code == 201, response.content
        entry = response.json()
        assert entry == {**self.DATA, "id": entry["id"], "is_day_off": False}
        # People do work during that time, so planning goes on
        assert date(2027, 8, 10) not in get_days_off(workspace.id, date(2027, 1, 1))

        address = f"{url}entries/{entry['id']}/"
        response = session_client.patch(address, {"is_day_off": True, "end_date": "2027-08-10"}, format="json")
        assert response.status_code == 200, response.content
        days = get_days_off(workspace.id, date(2027, 1, 1))
        assert date(2027, 8, 10) in days and date(2027, 8, 11) not in days
        assert len(session_client.get(url).json()["entries"]) == 1

        assert session_client.delete(address).status_code == 204
        assert session_client.get(url).json()["entries"] == []

    @pytest.mark.parametrize(
        "change",
        [
            {"end_date": "2027-08-08"},
            {"end_date": "2028-08-20"},
            {"name": " "},
            {"name": "x" * 61},
            {"start_date": None},
        ],
    )
    def test_wrong_input(self, session_client, url, change):
        assert session_client.post(f"{url}entries/", {**self.DATA, **change}, format="json").status_code == 400
        entry = session_client.post(f"{url}entries/", self.DATA, format="json").json()
        assert session_client.patch(f"{url}entries/{entry['id']}/", change, format="json").status_code == 400

    @pytest.mark.parametrize("role", [5, 15])
    def test_only_admins_change(self, session_client, workspace, url, role):
        entry = session_client.post(f"{url}entries/", self.DATA, format="json").json()
        client = client_with_role(workspace, role)
        assert client.get(url).status_code == 200
        assert client.post(f"{url}entries/", self.DATA, format="json").status_code == 403
        assert client.patch(f"{url}entries/{entry['id']}/", {"name": "x"}, format="json").status_code == 403
        assert client.delete(f"{url}entries/{entry['id']}/").status_code == 403
        assert client.patch(f"{url}holidays/epiphany/", {"is_active": False}, format="json").status_code == 403

    def test_other_workspaces_are_out_of_reach(self, session_client, url, create_user):
        other = Workspace.objects.create(name="Other", slug="other-calendar", owner=create_user)
        entry = CalendarEntry.objects.create(
            workspace=other, name="Other", start_date=date(2027, 8, 9), end_date=date(2027, 8, 20)
        )
        assert session_client.get(url).json()["entries"] == []
        assert session_client.delete(f"{url}entries/{entry.id}/").status_code == 404
        assert session_client.get("/api/workspaces/other-calendar/calendar/").status_code == 403


@pytest.mark.django_db(transaction=True)
@pytest.mark.usefixtures("resource_database_guard")
@pytest.mark.parametrize(
    "is_day_off, start, end", [(False, "2027-08-10", "2027-08-11"), (True, "2027-08-23", "2027-08-24")]
)
def test_moving_skips_only_days_off(session_client, workspace, create_user, mocker, is_day_off, start, end):
    mocker.patch("plane.utils.date_changes.issue_activity.delay")
    mocker.patch("plane.utils.date_changes.model_activity.delay")
    project = ProjectFactory(workspace=workspace, name="Vacation", identifier="VAC")
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    state = State.objects.create(project=project, name="Open", group="unstarted", color="#888", default=True)
    first, second = [
        Issue.objects.create(project=project, name=name, state=state, start_date=first, target_date=last)
        for name, first, last in (
            ("first", date(2027, 8, 2), date(2027, 8, 3)),
            ("second", date(2027, 8, 4), date(2027, 8, 5)),
        )
    ]
    IssueRelation.objects.create(
        project=project, workspace=workspace, issue=first, related_issue=second, relation_type="finish_to_start"
    )
    CalendarEntry.objects.create(
        workspace=workspace,
        name="Vacation",
        start_date=date(2027, 8, 10),
        end_date=date(2027, 8, 20),
        is_day_off=is_day_off,
    )
    response = session_client.post(
        f"/api/workspaces/{workspace.slug}/projects/{project.id}/issue-dates/",
        {"updates": [{"id": str(first.id), "target_date": "2027-08-09"}], "followers": "ask"},
        format="json",
    )
    assert response.status_code == 200, response.content
    change = response.json()["changes"][0]
    assert (change["name"], change["start_date"], change["target_date"]) == ("second", start, end)
