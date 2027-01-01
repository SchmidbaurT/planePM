# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import json
from datetime import date

import pytest
from rest_framework.test import APIClient

from plane.db.models import (
    Issue,
    IssueActivity,
    IssueRelation,
    ProjectMember,
    State,
    User,
    WorkspaceMember,
)
from plane.schmidbaur.models import IssueExtension, RelationExtension
from plane.tests.factories import ProjectFactory

pytestmark = [
    pytest.mark.contract,
    pytest.mark.django_db(transaction=True),
    pytest.mark.usefixtures("resource_database_guard"),
]

DETAILS = {
    "supplier": "Sample Coating",
    "order_number": "B-17",
    "sent_on": "2027-03-01",
    "returns_on": "2027-03-04",
}


@pytest.fixture(autouse=True)
def activity(mocker):
    mocker.patch("plane.app.views.issue.base.issue_activity.delay")
    mocker.patch("plane.app.views.issue.base.model_activity.delay")
    return mocker.patch("plane.schmidbaur.external.issue_activity.delay")


@pytest.fixture
def project(workspace, create_user):
    project = ProjectFactory(workspace=workspace, name="Container", identifier="CON")
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    State.objects.create(project=project, name="Open", group="unstarted", color="#888", default=True)
    State.objects.create(project=project, name="Done", group="completed", color="#888")
    return project


@pytest.fixture
def issues_url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/"


def add(project, name, start=None, end=None):
    return Issue.objects.create(
        project=project,
        name=name,
        state=State.objects.get(project=project, group="unstarted"),
        start_date=start and date(2027, 3, start),
        target_date=end and date(2027, 3, end),
    )


def make_external(client, issues_url, issue, **details):
    assert client.patch(f"{issues_url}{issue.id}/", {"execution": "external"}, format="json").status_code == 204
    response = client.patch(f"{issues_url}{issue.id}/external/", details, format="json")
    assert response.status_code == 200, response.json()
    return response.json()


class TestInternalOrExternal:
    def test_existing_work_items_are_internal(self, session_client, issues_url, project):
        issue = add(project, "Welding")
        assert not IssueExtension.objects.filter(issue=issue).exists()
        [row] = session_client.get(issues_url).json()["results"]
        assert (row["execution"], row["supplier"], row["returns_on"]) == ("internal", "", None)
        assert session_client.get(f"{issues_url}{issue.id}/").json()["execution"] == "internal"

    def test_change_and_create(self, session_client, issues_url, project):
        issue = add(project, "Coating")
        make_external(session_client, issues_url, issue, **DETAILS)
        shown = session_client.get(f"{issues_url}{issue.id}/").json()
        assert (shown["execution"], shown["supplier"]) == ("external", "Sample Coating")
        assert str(shown["returns_on"]) == "2027-03-04"
        new = session_client.post(issues_url, {"name": "Testing", "execution": "external"}, format="json").json()
        assert new["execution"] == "external"
        wrong = session_client.patch(f"{issues_url}{issue.id}/", {"execution": "other"}, format="json")
        assert wrong.status_code == 400

    def test_details_stay_when_it_becomes_internal(self, session_client, issues_url, project):
        issue = add(project, "Coating")
        make_external(session_client, issues_url, issue, **DETAILS)
        session_client.patch(f"{issues_url}{issue.id}/", {"execution": "internal"}, format="json")
        kept = session_client.get(f"{issues_url}{issue.id}/external/").json()
        assert {key: kept[key] for key in DETAILS} == DETAILS

    def test_filter_group_and_sort(self, session_client, issues_url, project, workspace):
        inside, touched, outside = add(project, "A"), add(project, "B"), add(project, "C")
        IssueExtension.objects.create(issue=touched, progress=20)
        make_external(session_client, issues_url, outside)

        def names(url, params):
            return [row["name"] for row in session_client.get(url, params).json()["results"]]

        everywhere = f"/api/workspaces/{workspace.slug}/issues/"
        for url in (issues_url, everywhere):
            assert names(url, {"execution": "external"}) == ["C"]
            assert sorted(names(url, {"execution": "internal"})) == ["A", "B"]
            for value, expected in (("external", ["C"]), ("internal", ["A", "B"]), ("external,internal", list("ABC"))):
                filters = json.dumps({"execution__in": value})
                assert sorted(names(url, {"filters": filters})) == expected, url
        assert names(issues_url, {"order_by": "execution"})[0] == "C"
        assert names(issues_url, {"order_by": "-execution"})[-1] == "C"
        groups = session_client.get(issues_url, {"group_by": "execution"}).json()["results"]
        assert {key: group["total_results"] for key, group in groups.items()} == {"internal": 2, "external": 1}
        assert inside.id


class TestDetails:
    def test_every_field_is_optional(self, session_client, issues_url, project, activity):
        issue = add(project, "Coating")
        saved = make_external(session_client, issues_url, issue, supplier="Sample Coating")
        assert saved == {
            "supplier": "Sample Coating",
            "order_number": "",
            "sent_on": None,
            "returns_on": None,
            "too_late_for": [],
        }
        assert json.loads(activity.call_args.kwargs["requested_data"]) == {"supplier": "Sample Coating"}
        activity.reset_mock()
        url = f"{issues_url}{issue.id}/external/"
        assert session_client.patch(url, {"supplier": "Sample Coating"}, format="json").status_code == 200
        assert not activity.called

    def test_not_back_before_it_is_sent(self, session_client, issues_url, project):
        issue = add(project, "Coating")
        url = f"{issues_url}{issue.id}/external/"
        data = {"sent_on": "2027-03-04", "returns_on": "2027-03-01"}
        response = session_client.patch(url, data, format="json")
        assert (response.status_code, response.json()["code"]) == (400, "RETURNS_BEFORE_SENT")
        assert session_client.get(url).json()["sent_on"] is None

    def test_names_who_has_to_wait(self, session_client, issues_url, project):
        coating, assembly, done = (
            add(project, "Coating", 1, 2),
            add(project, "Assembly", 4, 5),
            add(project, "Old", 3, 3),
        )
        Issue.objects.filter(pk=done.pk).update(state=State.objects.get(project=project, group="completed"))
        relation, _ = (
            IssueRelation.objects.create(
                project=project, issue=coating, related_issue=other, relation_type="finish_to_start"
            )
            for other in (assembly, done)
        )

        def late(returns_on):
            saved = make_external(session_client, issues_url, coating, returns_on=returns_on)
            return [issue["name"] for issue in saved["too_late_for"]]

        assert late("2027-03-03") == []
        assert late("2027-03-04") == ["Assembly"]
        RelationExtension.objects.create(relation=relation, buffer_days=1)
        assert late("2027-03-03") == ["Assembly"]
        assert late("2027-03-02") == []

    def test_suppliers_are_suggested(self, session_client, issues_url, project, workspace):
        for name, supplier in (("A", "Beta"), ("B", "Alpha"), ("C", "Beta"), ("D", "")):
            make_external(session_client, issues_url, add(project, name), supplier=supplier)
        assert session_client.get(f"/api/workspaces/{workspace.slug}/suppliers/").json() == ["Beta", "Alpha"]

    def test_who_may_see_and_change_it(self, issues_url, project, workspace):
        issue = add(project, "Coating")
        url = f"{issues_url}{issue.id}/external/"
        # Guests only see what they have created themselves
        for name, role, read, write in (("guest", 5, 404, 403), ("member", 15, 200, 200), ("other", None, 403, 403)):
            user = User.objects.create(email=f"{name}@example.com", username=name)
            WorkspaceMember.objects.create(workspace=workspace, member=user, role=role or 15)
            if role:
                ProjectMember.objects.create(project=project, member=user, role=role)
            client = APIClient()
            client.force_authenticate(user)
            assert client.get(url).status_code == read, name
            assert client.patch(url, {"supplier": name}, format="json").status_code == write, name

    def test_history(self, session_client, project, create_user):
        from plane.bgtasks.issue_activities_task import issue_activity as write

        issue = add(project, "Coating")
        write(
            type="issue.activity.updated",
            requested_data=json.dumps({"execution": "external", "supplier": "Beta", "returns_on": None}),
            current_instance=json.dumps({"execution": "internal", "supplier": "", "returns_on": None}),
            issue_id=str(issue.id),
            actor_id=str(create_user.id),
            project_id=str(project.id),
            epoch=1,
        )
        rows = IssueActivity.objects.filter(issue=issue).values_list("field", "old_value", "new_value")
        assert sorted(rows) == [("execution", "internal", "external"), ("supplier", "", "Beta")]
