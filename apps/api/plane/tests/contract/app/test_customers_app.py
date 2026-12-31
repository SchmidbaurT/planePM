# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from uuid import uuid4

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from plane.db.models import ProjectMember, User, Workspace, WorkspaceMember
from plane.schmidbaur.models import Customer, ProjectExtension
from plane.tests.factories import ProjectFactory

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 50


@pytest.fixture
def url(workspace):
    return f"/api/workspaces/{workspace.slug}/customers/"


@pytest.fixture
def customer(workspace):
    return Customer.objects.create(workspace=workspace, name="Sample Works", number="0010", contact_name="Pat")


@pytest.fixture
def project(workspace, create_user):
    project = ProjectFactory(workspace=workspace, name="Container", identifier="CON")
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    return project


def client_with_role(workspace, role, *projects):
    user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
    for project in projects:
        ProjectMember.objects.create(project=project, member=user, role=role)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def upload(client, url, data, name="logo.png"):
    return client.put(url, {"logo": SimpleUploadedFile(name, data)}, format="multipart")


class TestCustomers:
    def test_create_change_and_delete(self, session_client, url):
        response = session_client.post(url, {"name": " Sample Works ", "number": "0010"}, format="json")
        assert response.status_code == 201, response.content
        customer = response.json()
        # Leading zeros are part of the number in SAP
        assert (customer["name"], customer["number"], customer["is_active"]) == ("Sample Works", "0010", True)
        address = f"{url}{customer['id']}/"
        assert session_client.patch(address, {"is_active": False}, format="json").json()["is_active"] is False
        assert session_client.delete(address).status_code == 204
        assert session_client.get(url).json() == []

    def test_wrong_input(self, session_client, url, customer):
        for data in ({"name": ""}, {"name": "sample works"}, {"name": "x", "contact_email": "nobody"}):
            assert session_client.post(url, data, format="json").status_code == 400
        # Its own name is no duplicate
        assert session_client.patch(f"{url}{customer.id}/", {"name": "SAMPLE WORKS"}, format="json").status_code == 200

    def test_customer_with_projects_stays(self, session_client, url, customer, project):
        ProjectExtension.objects.create(project=project, customer=customer)
        assert session_client.get(url).json()[0]["project_count"] == 1
        response = session_client.delete(f"{url}{customer.id}/")
        assert (response.status_code, response.json()["code"]) == (409, "CUSTOMER_IN_USE")

    def test_guests_see_name_and_logo_of_their_projects(self, workspace, url, customer, project):
        ProjectExtension.objects.create(project=project, customer=customer)
        Customer.objects.create(workspace=workspace, name="Another one")
        client = client_with_role(workspace, 5, project)
        rows = client.get(url).json()
        assert rows == [{"id": str(customer.id), "name": "Sample Works", "is_active": True, "logo_url": None}]
        assert client.post(url, {"name": "x"}, format="json").status_code == 403
        assert client.delete(f"{url}{customer.id}/").status_code == 403

    def test_other_workspaces_are_out_of_reach(self, session_client, url, create_user):
        other = Workspace.objects.create(name="Other", slug="other-customers", owner=create_user)
        foreign = Customer.objects.create(workspace=other, name="Foreign", logo=PNG, logo_type="image/png")
        assert session_client.get(url).json() == []
        assert session_client.patch(f"{url}{foreign.id}/", {"name": "x"}, format="json").status_code == 404
        assert session_client.get(f"{url}{foreign.id}/logo/").status_code == 404


class TestLogo:
    def test_upload_show_and_remove(self, session_client, url, customer):
        address = f"{url}{customer.id}/logo/"
        assert session_client.get(address).status_code == 404
        response = upload(session_client, address, PNG)
        assert response.status_code == 200, response.content
        logo_url = response.json()["logo_url"]
        assert session_client.get(url).json()[0]["logo_url"] == logo_url
        picture = session_client.get(logo_url)
        assert (picture.content, picture["Content-Type"]) == (PNG, "image/png")
        assert picture["X-Content-Type-Options"] == "nosniff"
        # Browsers keep a picture for good, so another one needs another address
        assert upload(session_client, address, PNG + b"1").json()["logo_url"] != logo_url
        assert session_client.delete(address).json()["logo_url"] is None
        assert session_client.get(address).status_code == 404

    @pytest.mark.parametrize(
        "data, code",
        [
            (b"<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>", "LOGO_INVALID"),
            (b"GIF89a", "LOGO_INVALID"),
            (PNG + b"0" * 500 * 1024, "LOGO_TOO_LARGE"),
        ],
    )
    def test_only_small_pictures(self, session_client, url, customer, data, code):
        response = upload(session_client, f"{url}{customer.id}/logo/", data)
        assert (response.status_code, response.json()["code"]) == (400, code)

    def test_guests_cannot_upload(self, workspace, url, customer):
        assert upload(client_with_role(workspace, 5), f"{url}{customer.id}/logo/", PNG).status_code == 403


class TestProfile:
    def test_set_and_remove_the_customer(self, session_client, workspace, project, customer):
        profiles = f"/api/workspaces/{workspace.slug}/project-profiles/"
        address = f"/api/workspaces/{workspace.slug}/projects/{project.id}/profile/"
        assert session_client.get(profiles).json() == []
        response = session_client.patch(address, {"customer_id": str(customer.id)}, format="json")
        assert response.status_code == 200, response.content
        expected = {"project_id": str(project.id), "customer_id": str(customer.id), "uses_customer_logo": True}
        assert session_client.get(profiles).json() == [expected]
        # The other settings of the project stay as they are
        ProjectExtension.objects.filter(project=project).update(date_change="warn")
        session_client.patch(address, {"customer_id": None, "uses_customer_logo": False}, format="json")
        extension = ProjectExtension.objects.get(project=project)
        assert (extension.customer, extension.uses_customer_logo, extension.date_change) == (None, False, "warn")

    def test_only_customers_of_the_workspace(self, session_client, workspace, project, create_user):
        other = Workspace.objects.create(name="Other", slug="other-profile", owner=create_user)
        foreign = Customer.objects.create(workspace=other, name="Foreign")
        address = f"/api/workspaces/{workspace.slug}/projects/{project.id}/profile/"
        assert session_client.patch(address, {"customer_id": str(foreign.id)}, format="json").status_code == 400

    def test_guests_only_read_their_projects(self, workspace, project, customer):
        ProjectExtension.objects.create(project=project, customer=customer)
        hidden = ProjectFactory(workspace=workspace, name="Hidden", identifier="HID")
        ProjectExtension.objects.create(project=hidden)
        client = client_with_role(workspace, 5, project)
        rows = client.get(f"/api/workspaces/{workspace.slug}/project-profiles/").json()
        assert [row["project_id"] for row in rows] == [str(project.id)]
        address = f"/api/workspaces/{workspace.slug}/projects/{project.id}/profile/"
        assert client.patch(address, {"customer_id": None}, format="json").status_code == 403
