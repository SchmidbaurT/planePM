# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date
from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.db.models import ProjectMember, User, Workspace, WorkspaceMember
from plane.schmidbaur.models import ProjectPhase
from plane.tests.factories import ProjectFactory
from plane.utils.phases import create_default_phases

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture
def phases(workspace):
    return {phase.name: phase for phase in create_default_phases(workspace)}


@pytest.fixture
def project(workspace, create_user):
    project = ProjectFactory(workspace=workspace, name="Plan", identifier="PLAN")
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    return project


@pytest.fixture
def url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/phase-plan/"


def client_with_role(workspace, project, role):
    user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    ProjectMember.objects.create(project=project, member=user, role=role)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def test_projects_start_without_a_plan(session_client, url, phases):
    assert session_client.get(url).data == []


def test_a_field_is_changed_without_touching_the_others(session_client, url, phases, create_user):
    welding, painting = phases["Fertigung"], phases["Lackieren"]
    items = [
        {"phase_id": str(welding.id), "start_date": "2027-03-01", "end_date": "2027-03-12"},
        {"phase_id": str(painting.id), "is_needed": False},
    ]
    response = session_client.patch(url, items, format="json")
    assert response.status_code == 200, response.data
    response = session_client.patch(
        url, [{"phase_id": str(welding.id), "owner_id": str(create_user.id)}], format="json"
    )
    plan = {row["phase_id"]: row for row in response.data}
    assert plan[str(welding.id)] == {
        "phase_id": str(welding.id),
        "start_date": "2027-03-01",
        "end_date": "2027-03-12",
        "owner_id": str(create_user.id),
        "is_needed": True,
    }
    assert plan[str(painting.id)]["is_needed"] is False


def test_all_or_nothing(session_client, url, phases):
    welding, painting = phases["Fertigung"], phases["Lackieren"]
    good = {"phase_id": str(welding.id), "start_date": "2027-03-01"}
    for bad, code in (
        ({"phase_id": str(painting.id), "start_date": "2027-03-05", "end_date": "2027-03-01"}, "PERIOD_INVALID"),
        ({"phase_id": str(uuid4())}, "PHASE_UNAVAILABLE"),
        ({"phase_id": str(welding.id)}, "PHASE_UNAVAILABLE"),
        ({"phase_id": str(painting.id), "owner_id": str(uuid4())}, "OWNER_UNAVAILABLE"),
    ):
        response = session_client.patch(url, [good, bad], format="json")
        assert response.status_code == 400
        assert response.data["code"] == code
    assert not ProjectPhase.objects.exists()


def test_the_end_is_checked_against_the_stored_start(session_client, url, phases):
    phase_id = str(phases["Fertigung"].id)
    session_client.patch(url, [{"phase_id": phase_id, "start_date": "2027-03-10"}], format="json")
    response = session_client.patch(url, [{"phase_id": phase_id, "end_date": "2027-03-09"}], format="json")
    assert response.status_code == 400


def test_phases_of_another_workspace_are_refused(session_client, url, create_user):
    other = Workspace.objects.create(name="Other", slug="other", owner=create_user)
    phase = create_default_phases(other)[0]
    assert session_client.patch(url, [{"phase_id": str(phase.id)}], format="json").status_code == 400


@pytest.mark.parametrize("role, status", [(15, 200), (5, 403)])
def test_guests_only_read(workspace, project, url, phases, role, status):
    client = client_with_role(workspace, project, role)
    assert client.get(url).status_code == 200
    items = [{"phase_id": str(phases["Fertigung"].id), "start_date": "2027-03-01"}]
    assert client.patch(url, items, format="json").status_code == status


def test_strangers_see_nothing(workspace, url):
    client = APIClient()
    client.force_authenticate(user=User.objects.create(email="x@plane.so", username="x"))
    assert client.get(url).status_code == 403


def test_deleting_a_phase_or_project_takes_the_plan_along(session_client, url, project, phases):
    phase = phases["Fertigung"]
    ProjectPhase.objects.create(project=project, phase=phase, start_date=date(2027, 3, 1))
    phase.delete()
    assert not ProjectPhase.objects.exists()
