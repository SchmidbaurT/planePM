# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import json
from datetime import date
from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.bgtasks.issue_activities_task import issue_activity
from plane.db.models import Issue, IssueActivity, Project, ProjectMember, State, User, Workspace, WorkspaceMember
from plane.schmidbaur.models import IssueExtension, Phase, ProjectPhase
from plane.tests.factories import ProjectFactory
from plane.utils.phases import DEFAULT_PHASES, create_default_phases, read_phase_id

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture
def url(workspace):
    return f"/api/workspaces/{workspace.slug}/phases/"


@pytest.fixture
def phases(workspace):
    return {phase.name: phase for phase in create_default_phases(workspace)}


@pytest.fixture
def project(workspace, create_user):
    project = ProjectFactory(workspace=workspace, name="Phases", identifier="PHASE")
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    State.objects.create(project=project, name="Open", group="unstarted", color="#888", default=True)
    return project


@pytest.fixture
def issues_url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/issues/"


def client_with_role(workspace, role):
    user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def add(project, name="Task", parent=None, phase=None, **data):
    issue = Issue.objects.create(project=project, name=name, parent=parent, state=project.project_state.first(), **data)
    if phase:
        IssueExtension.objects.create(issue=issue, phase=phase)
    return issue


class TestSettings:
    def test_defaults_only_for_an_empty_list(self, session_client, url):
        response = session_client.post(f"{url}defaults/")
        assert response.status_code == 201, response.content
        rows = [(row["name"], row["short_name"], row["color"]) for row in response.json()]
        assert rows == list(DEFAULT_PHASES)
        assert session_client.post(f"{url}defaults/").status_code == 400
        assert len(session_client.get(url).json()) == 10

    def test_create_rename_recolor_and_switch_off(self, session_client, url, phases):
        response = session_client.post(
            url, {"name": " Montage ", "short_name": "mo", "color": "#aabbcc"}, format="json"
        )
        assert response.status_code == 201, response.content
        row = response.json()
        assert (row["name"], row["short_name"], row["color"], row["sort_order"]) == ("Montage", "MO", "#AABBCC", 11)
        changes = {"name": "Vormontage", "color": "#112233", "is_active": False}
        assert session_client.patch(f"{url}{row['id']}/", changes, format="json").status_code == 200
        assert session_client.get(url).json()[-1] == {**row, **changes}

    @pytest.mark.parametrize(
        "data",
        [
            {"name": "konstruktion"},
            {"short_name": "ko"},
            {"short_name": "ZUVIEL"},
            {"name": "  "},
            {"color": "red"},
            {"color": "#12345"},
        ],
    )
    def test_invalid_values(self, session_client, url, phases, data):
        data = {"name": "Neu", "short_name": "NE", "color": "#112233", **data}
        assert session_client.post(url, data, format="json").status_code == 400
        assert Phase.objects.count() == 10

    def test_order(self, session_client, url, phases):
        ids = [row["id"] for row in session_client.get(url).json()]
        turned = [ids[-1], *ids[:-1]]
        response = session_client.post(f"{url}order/", {"phase_ids": turned}, format="json")
        assert [row["id"] for row in response.json()] == turned
        # Someone else has added or removed one in the meantime
        for wrong in (turned[1:], [*turned, str(uuid4())], [*turned[1:], turned[1]], None):
            assert session_client.post(f"{url}order/", {"phase_ids": wrong}, format="json").status_code == 400
        assert [row["id"] for row in session_client.get(url).json()] == turned

    def test_delete_only_unused(self, session_client, url, phases, project):
        issue = add(project, phase=phases["Einkauf"])
        response = session_client.delete(f"{url}{phases['Einkauf'].id}/")
        assert response.status_code == 400
        assert "PHASE_IN_USE" in str(response.json())
        assert read_phase_id(issue) == phases["Einkauf"].id
        assert session_client.delete(f"{url}{phases['Versand'].id}/").status_code == 204
        assert Phase.objects.count() == 9

    @pytest.mark.parametrize("role", [15, 5])
    def test_only_admins_change(self, workspace, url, phases, role):
        client = client_with_role(workspace, role)
        phase = phases["Einkauf"]
        assert client.get(url).status_code == 200
        data = {"name": "Neu", "short_name": "NE", "color": "#112233"}
        assert client.post(url, data, format="json").status_code == 403
        assert client.patch(f"{url}{phase.id}/", {"name": "Neu"}, format="json").status_code == 403
        assert client.delete(f"{url}{phase.id}/").status_code == 403
        assert client.post(f"{url}order/", {"phase_ids": []}, format="json").status_code == 403
        assert client.post(f"{url}defaults/").status_code == 403
        phase.refresh_from_db()
        assert phase.name == "Einkauf"

    def test_other_workspaces_are_out_of_reach(self, session_client, url, create_user):
        stranger = User.objects.create(email="stranger@plane.so", username="stranger")
        other = Workspace.objects.create(name="Other", slug="other-phases", owner=stranger)
        phase = create_default_phases(other)[0]
        assert session_client.get("/api/workspaces/other-phases/phases/").status_code == 403
        assert session_client.patch(f"{url}{phase.id}/", {"name": "Neu"}, format="json").status_code == 404
        assert session_client.delete(f"{url}{phase.id}/").status_code == 404


class TestWorkItems:
    def test_set_change_and_clear(self, session_client, issues_url, project, phases):
        issue = add(project)
        for phase in (phases["Fertigung"], phases["Lackieren"], None):
            value = str(phase.id) if phase else None
            response = session_client.patch(f"{issues_url}{issue.id}/", {"phase_id": value}, format="json")
            assert response.status_code == 204, response.content
            assert session_client.get(f"{issues_url}{issue.id}/").json()["phase_id"] == value
            assert session_client.get(issues_url).json()["results"][0]["phase_id"] == value

    def test_other_workspace_and_switched_off_are_refused(self, session_client, issues_url, project, phases):
        stranger = User.objects.create(email="stranger@plane.so", username="stranger")
        other = Workspace.objects.create(name="Other", slug="other-phases", owner=stranger)
        foreign = create_default_phases(other)[0]
        off = phases["Einkauf"]
        kept = add(project, phase=off)
        Phase.objects.filter(pk=off.pk).update(is_active=False)
        issue = add(project)
        for phase in (foreign, off):
            response = session_client.patch(f"{issues_url}{issue.id}/", {"phase_id": str(phase.id)}, format="json")
            assert response.status_code == 400
            data = {"name": "New", "phase_id": str(phase.id)}
            assert session_client.post(issues_url, data, format="json").status_code == 400
        assert not Issue.objects.filter(name="New").exists()
        assert read_phase_id(issue) is None
        # A work item that has it already can still be edited, also with a form that sends everything back
        data = {"phase_id": str(off.id), "name": "Renamed"}
        assert session_client.patch(f"{issues_url}{kept.id}/", data, format="json").status_code == 204
        assert read_phase_id(kept) == off.id

    def test_progress_and_phase_do_not_get_in_each_others_way(self, session_client, issues_url, project, phases):
        issue = add(project)
        session_client.patch(f"{issues_url}{issue.id}/", {"progress": 40}, format="json")
        session_client.patch(f"{issues_url}{issue.id}/", {"phase_id": str(phases["Einkauf"].id)}, format="json")
        extension = IssueExtension.objects.get(issue=issue)
        assert (extension.progress, extension.phase) == (40, phases["Einkauf"])

    def test_new_sub_work_item_takes_over_the_phase(self, session_client, issues_url, project, phases):
        parent = add(project, phase=phases["Fertigung"])
        data = {"name": "Part", "parent_id": str(parent.id)}
        response = session_client.post(issues_url, data, format="json")
        assert response.status_code == 201, response.content
        assert response.json()["phase_id"] == str(phases["Fertigung"].id)
        for value in (str(phases["Lackieren"].id), None):
            response = session_client.post(issues_url, {**data, "phase_id": value}, format="json")
            assert response.json()["phase_id"] == value

    def test_parent_fills_only_what_is_empty(self, session_client, issues_url, project, phases):
        top = add(project, "Top")
        empty = add(project, "Empty", parent=top)
        below = add(project, "Below", parent=empty)
        own = add(project, "Own", parent=top, phase=phases["Versand"])
        IssueExtension.objects.create(issue=below, progress=30)
        value = str(phases["Fertigung"].id)
        assert session_client.patch(f"{issues_url}{top.id}/", {"phase_id": value}, format="json").status_code == 204
        assert [read_phase_id(issue) for issue in (top, empty, below, own)] == [
            phases["Fertigung"].id,
            phases["Fertigung"].id,
            phases["Fertigung"].id,
            phases["Versand"].id,
        ]
        assert IssueExtension.objects.get(issue=below).progress == 30
        entry = IssueActivity.objects.get(issue=below, field="phase")
        assert (entry.old_value, entry.new_value) == ("", "Fertigung")
        # Taking it away again, or changing it, leaves the ones below alone
        session_client.patch(f"{issues_url}{top.id}/", {"phase_id": None}, format="json")
        assert read_phase_id(empty) == phases["Fertigung"].id

    def test_moving_below_a_parent(self, session_client, issues_url, project, phases):
        parent = add(project, phase=phases["Fertigung"])
        first, second = add(project), add(project)
        data = {"parent_id": str(parent.id)}
        assert session_client.patch(f"{issues_url}{first.id}/", data, format="json").status_code == 204
        response = session_client.post(
            f"{issues_url}{parent.id}/sub-issues/", {"sub_issue_ids": [str(second.id)]}, format="json"
        )
        assert response.status_code == 200, response.content
        assert response.json()["sub_issues"][0]["phase_id"] == str(phases["Fertigung"].id)
        assert read_phase_id(first) == read_phase_id(second) == phases["Fertigung"].id

    def test_group_filter_and_sort(self, session_client, issues_url, project, phases):
        add(project, "paint", phase=phases["Lackieren"])
        add(project, "design", phase=phases["Konstruktion"])
        add(project, "loose")
        response = session_client.get(issues_url, {"group_by": "phase_id"})
        assert response.status_code == 200, response.content
        groups = response.json()["results"]
        assert len(groups) == 11
        names = {key: [row["name"] for row in group["results"]] for key, group in groups.items() if group["results"]}
        assert names == {
            str(phases["Lackieren"].id): ["paint"],
            str(phases["Konstruktion"].id): ["design"],
            "None": ["loose"],
        }
        assert groups["None"]["total_results"] == 1
        response = session_client.get(issues_url, {"group_by": "state_id", "sub_group_by": "phase_id"})
        assert response.status_code == 200, response.content

        # Loading more of one group
        for value, name in ((str(phases["Lackieren"].id), "paint"), ("None", "loose")):
            rows = session_client.get(issues_url, {"phase": value}).json()["results"]
            assert [row["name"] for row in rows] == [name]

        def order(**params):
            return [row["name"] for row in session_client.get(issues_url, params).json()["results"]]

        assert order(order_by="phase_order") == ["design", "paint", "loose"]
        assert order(filters=json.dumps({"phase_id__in": str(phases["Lackieren"].id)})) == ["paint"]

    def test_history(self, project, create_user, phases):
        issue = add(project)
        issue_activity(
            type="issue.activity.updated",
            requested_data=json.dumps({"phase_id": str(phases["Lackieren"].id)}),
            current_instance=json.dumps({"phase_id": str(phases["Fertigung"].id)}),
            issue_id=str(issue.id),
            actor_id=str(create_user.id),
            project_id=str(project.id),
            epoch=1,
        )
        entry = IssueActivity.objects.get(issue=issue, field="phase")
        assert (entry.old_value, entry.new_value) == ("Fertigung", "Lackieren")

    def test_public_api(self, api_key_client, workspace, project, phases):
        issue = add(project)
        url = f"/api/v1/workspaces/{workspace.slug}/projects/{project.id}/work-items/"
        value = str(phases["Versand"].id)
        response = api_key_client.patch(f"{url}{issue.id}/", {"phase_id": value}, format="json")
        assert response.status_code == 200, response.content
        assert response.json()["phase_id"] == value
        assert api_key_client.get(url, {"order_by": "phase_order"}).json()["results"][0]["phase_id"] == value


@pytest.mark.django_db(transaction=True)
@pytest.mark.usefixtures("resource_database_guard")
def test_template_keeps_phases_that_are_still_in_use(session_client, workspace, project, phases, create_user):
    root = f"/api/workspaces/{workspace.slug}"
    add(project, "paint", phase=phases["Lackieren"])
    add(project, "design", phase=phases["Konstruktion"], start_date=date(2027, 3, 1), target_date=date(2027, 3, 5))
    ProjectPhase.objects.create(
        project=project,
        phase=phases["Konstruktion"],
        start_date=date(2027, 3, 1),
        end_date=date(2027, 3, 4),
        owner=create_user,
    )
    ProjectPhase.objects.create(project=project, phase=phases["Versand"], is_needed=False)
    data = {"name": "Template", "source_project_id": str(project.id)}
    response = session_client.post(f"{root}/project-templates/", data, format="json")
    assert response.status_code == 201, response.content
    Phase.objects.filter(pk=phases["Lackieren"].pk).update(is_active=False)
    data = {"name": "Next", "identifier": "NEXT", "template_id": response.json()["id"]}
    data["template_start_date"] = "2027-05-03"
    response = session_client.post(f"{root}/projects/", data, format="json")
    assert response.status_code == 201, response.content
    copies = {issue.name: read_phase_id(issue) for issue in Issue.objects.filter(project__identifier="NEXT")}
    assert copies == {"paint": None, "design": phases["Konstruktion"].id}
    assert Project.objects.filter(identifier="NEXT").exists()
    plan = ProjectPhase.objects.filter(project__identifier="NEXT").order_by("phase__sort_order")
    assert list(plan.values_list("phase__name", "start_date", "end_date", "owner", "is_needed")) == [
        # The five working days of the task, with Ascension Day in between, not the old target of four
        ("Konstruktion", date(2027, 5, 3), date(2027, 5, 10), None, True),
        ("Versand", None, None, None, False),
    ]
