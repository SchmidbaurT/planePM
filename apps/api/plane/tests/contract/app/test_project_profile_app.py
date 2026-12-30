# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.db.models import ProjectMember, User, Workspace, WorkspaceMember
from plane.schmidbaur.models import Customer, ProjectChange, ProjectExtension
from plane.tests.factories import ProjectFactory

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


def make_project(workspace, user, name, identifier, **data):
    project = ProjectFactory(workspace=workspace, name=name, identifier=identifier, **data)
    ProjectMember.objects.get_or_create(project=project, member=user, defaults={"role": 20})
    return project


@pytest.fixture
def project(workspace, create_user):
    return make_project(workspace, create_user, "Container", "CON")


@pytest.fixture
def customer(workspace):
    return Customer.objects.create(workspace=workspace, name="Sample Works")


@pytest.fixture
def url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/profile/"


@pytest.fixture
def profiles_url(workspace):
    return f"/api/workspaces/{workspace.slug}/project-profiles/"


def client_with_role(workspace, role, *projects):
    user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    for project in projects:
        ProjectMember.objects.create(project=project, member=user, role=role)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


class TestDetails:
    def test_change_and_read(self, session_client, url, profiles_url, project, customer):
        assert session_client.get(profiles_url).json() == []
        data = {
            "customer_id": str(customer.id),
            "number_switchgear": "0012-A",
            "kind": "container",
            "corrosion": "C5",
            "color_ral": "7035",
        }
        response = session_client.patch(url, data, format="json")
        assert response.status_code == 200, response.content
        [profile] = session_client.get(profiles_url).json()
        assert {key: profile[key] for key in data} == data
        assert (profile["project_id"], profile["uses_customer_logo"]) == (str(project.id), True)

    def test_other_settings_stay(self, session_client, url, project, customer):
        ProjectExtension.objects.create(project=project, customer=customer, date_change="warn", color_ral="7035")
        session_client.patch(url, {"customer_id": None, "uses_customer_logo": False}, format="json")
        extension = ProjectExtension.objects.get(project=project)
        assert (extension.customer, extension.uses_customer_logo) == (None, False)
        assert (extension.date_change, extension.color_ral) == ("warn", "7035")

    @pytest.mark.parametrize(
        "data",
        [
            {"kind": "boat"},
            {"corrosion": "C9"},
            {"color_ral": "70"},
            {"color_ral": "blue"},
            {"number_systems": "x" * 41},
            {"customer_id": str(uuid4())},
        ],
    )
    def test_wrong_input(self, session_client, url, data):
        assert session_client.patch(url, data, format="json").status_code == 400
        assert not ProjectChange.objects.exists()

    def test_customer_of_another_workspace(self, session_client, url, create_user):
        other = Workspace.objects.create(name="Other", slug="other-profile", owner=create_user)
        foreign = Customer.objects.create(workspace=other, name="Foreign")
        assert session_client.patch(url, {"customer_id": str(foreign.id)}, format="json").status_code == 400

    def test_guests_only_read_their_projects(self, workspace, project, url, profiles_url):
        ProjectExtension.objects.create(project=project)
        ProjectExtension.objects.create(project=ProjectFactory(workspace=workspace, name="Hidden", identifier="HID"))
        client = client_with_role(workspace, 5, project)
        assert [row["project_id"] for row in client.get(profiles_url).json()] == [str(project.id)]
        assert client.patch(url, {"color_ral": "7035"}, format="json").status_code == 403
        assert client.get(f"{url}changes/").status_code == 200
        assert client_with_role(workspace, 5).get(f"{url}changes/").status_code == 403


class TestNumbers:
    def test_a_number_is_used_once_per_company(self, session_client, workspace, create_user, url):
        other = make_project(workspace, create_user, "Cabin", "CAB")
        ProjectExtension.objects.create(project=other, number_switchgear="0012-A")
        response = session_client.patch(url, {"number_switchgear": "0012-a"}, format="json")
        assert response.status_code == 400
        assert response.json() == {"code": ["NUMBER_IN_USE"], "field": ["number_switchgear"], "project": ["Cabin"]}
        # The other company counts for itself, and its own number is no duplicate
        for _ in range(2):
            assert session_client.patch(url, {"number_systems": "0012-A"}, format="json").status_code == 200
        # Any number of projects can be without one
        assert session_client.patch(url, {"number_switchgear": ""}, format="json").status_code == 200

    def test_a_secret_project_is_not_given_away(self, workspace, project, url):
        secret = ProjectFactory(workspace=workspace, name="Secret", identifier="SEC", network=0)
        ProjectExtension.objects.create(project=secret, number_switchgear="0012")
        response = client_with_role(workspace, 15, project).patch(url, {"number_switchgear": "0012"}, format="json")
        assert (response.status_code, response.json()["project"]) == (400, [""])

    def test_search_finds_number_and_customer(self, session_client, workspace, project, customer):
        ProjectExtension.objects.create(project=project, customer=customer, number_systems="P02-008200")
        for query, count in (("008200", 1), ("sample wo", 1), ("009999", 0)):
            response = session_client.get(
                f"/api/workspaces/{workspace.slug}/search/", {"search": query, "workspace_search": "true"}
            )
            assert response.status_code == 200, response.content
            assert len(response.json()["results"]["project"]) == count


class TestApproval:
    def test_give_and_take_back(self, session_client, url, project, create_user):
        data = {"is_approved": True, "approval_note": "By mail", "approved_at": "2001-01-01T00:00:00Z"}
        profile = session_client.patch(url, data, format="json").json()
        # The time comes from the server
        assert profile["approved_at"] > "2020"
        assert (profile["approved_by_name"], profile["approval_note"]) == (create_user.display_name, "By mail")
        approved_at = profile["approved_at"]
        assert session_client.patch(url, {"is_approved": True}, format="json").json()["approved_at"] == approved_at

        profile = session_client.patch(url, {"is_approved": False}, format="json").json()
        assert (profile["approved_at"], profile["approved_by_name"], profile["approval_note"]) == (None, None, "")
        changes = session_client.get(f"{url}changes/").json()
        assert [(item["field"], item["before"], item["after"]) for item in changes] == [
            ("approval_note", "By mail", ""),
            ("approved", "yes", ""),
            ("approval_note", "", "By mail"),
            ("approved", "", "yes"),
        ]
        assert {item["actor_name"] for item in changes} == {create_user.display_name}

    def test_only_real_changes_are_kept(self, session_client, url, customer):
        for _ in range(2):
            session_client.patch(url, {"customer_id": str(customer.id), "corrosion": ""}, format="json")
        changes = session_client.get(f"{url}changes/").json()
        assert [(item["field"], item["after"]) for item in changes] == [("customer", "Sample Works")]
