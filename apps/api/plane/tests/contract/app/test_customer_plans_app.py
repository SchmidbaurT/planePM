# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import json
from datetime import UTC, date, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
import requests
from rest_framework.test import APIClient

from plane.db.models import Issue, ProjectMember, ProjectMilestone, State, User, WorkspaceMember
from plane.schmidbaur.models import (
    Customer,
    CustomerPlan,
    DocumentSettings,
    IssueExtension,
    MilestoneExtension,
    Phase,
    ProjectExtension,
    ProjectPhase,
)
from plane.tests.factories import ProjectFactory
from plane.utils.customer_plan import get_changes, get_revision

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

PDF = b"%PDF-1.7 sample"
SECRET = "only for us"


@pytest.fixture
def live(monkeypatch, settings):
    """Stands in for the live server and keeps what it was sent"""
    settings.LIVE_INTERNAL_URL = "http://live.test/live/"
    settings.LIVE_SERVER_SECRET_KEY = "secret"
    calls = []

    def post(url, json, headers, timeout):
        calls.append(SimpleNamespace(url=url, body=json, headers=headers))
        return SimpleNamespace(status_code=200, content=PDF)

    monkeypatch.setattr("plane.utils.customer_plan.requests.post", post)
    return calls


@pytest.fixture
def phases(workspace):
    return [
        Phase.objects.create(workspace=workspace, name=name, short_name=name[:2], color="#112233", sort_order=position)
        for position, name in enumerate(("Konstruktion", "Fertigung", "Lackieren", "Versand"), 1)
    ]


@pytest.fixture
def project(workspace, create_user, phases):
    """A project with something internal wherever that is possible"""
    create_user.first_name, create_user.last_name = "Erika", "Muster"
    create_user.save()
    project = ProjectFactory(workspace=workspace, name="Container Süd", identifier="CON", project_lead=create_user)
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    customer = Customer.objects.create(
        workspace=workspace,
        name="Beispiel AG",
        number="99887",
        contact_name=SECRET,
        note=SECRET,
        logo=b"\x89PNG\r\n\x1a\n",
        logo_type="image/png",
        logo_version="1",
    )
    ProjectExtension.objects.create(
        project=project,
        customer=customer,
        number_switchgear="P00/000001",
        kind="container",
        corrosion="C4",
        corrosion_note=SECRET,
        color_ral="7035",
        color_note=SECRET,
        # Late in the evening, which is the next day in Germany
        approved_at=datetime(2026, 11, 11, 23, 30, tzinfo=UTC),
        approval_note=SECRET,
    )
    states = {
        group: State.objects.create(project=project, workspace=workspace, name=group, group=group)
        for group in ("unstarted", "started", "completed", "cancelled")
    }

    def add(name, phase, state, start, end, parent=None, **own):
        issue = Issue.objects.create(
            project=project,
            workspace=workspace,
            name=name,
            state=states[state],
            start_date=start,
            target_date=end,
            parent=parent,
            description_html=f"<p>{SECRET}</p>",
        )
        IssueExtension.objects.update_or_create(issue=issue, defaults={"phase": phase, **own})
        return issue

    design, production, painting, _ = phases
    add("Zeichnungen", design, "completed", date(2026, 10, 5), date(2026, 10, 30))
    frame = add("Rahmen", production, "started", date(2026, 11, 2), date(2026, 12, 11))
    external = {"execution": "external", "supplier": SECRET, "order_number": SECRET}
    add("Schweißen", None, "unstarted", date(2026, 11, 9), date(2026, 12, 11), frame, **external)
    add("Verworfen", production, "cancelled", date(2027, 5, 1), date(2027, 6, 30))
    # Only planned, without a task so far
    ProjectPhase.objects.create(
        project=project, phase=painting, start_date=date(2026, 12, 14), end_date=date(2027, 1, 15)
    )
    delivery = ProjectMilestone.objects.create(
        project=project,
        workspace=workspace,
        name="Liefertermin",
        description=SECRET,
        target_date=date(2027, 2, 1),
        original_target_date=date(2027, 1, 20),
        owner=create_user,
    )
    MilestoneExtension.objects.create(milestone=delivery, kind="delivery", buffer_days=7)
    return project


@pytest.fixture
def url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/customer-plans/"


def release(client, url, reason="", **options):
    response = client.post(url, {"options": options, "reason": reason}, format="json")
    assert response.status_code == 201, response.content
    return response.json()


class TestContent:
    def test_says_what_a_customer_needs(self, session_client, url, live, phases):
        release(session_client, url)
        body = live[0].body
        assert live[0].url == "http://live.test/live/project-plan-pdf/"
        assert live[0].headers == {"live-server-secret-key": "secret"}
        assert body["document"]["id"] == "TP-P00-000001"
        assert body["document"]["revision"] == "A"
        assert body["document"]["timezone"] in ("MEZ", "MESZ")
        assert body["project"]["lead"] == "Erika Muster"
        assert body["project"]["approved_on"] == "2026-11-12"
        assert body["customer"]["logo"].startswith("data:image/png;base64,")
        assert [(item["name"], item["start"], item["end"], item["state"]) for item in body["phases"]] == [
            ("Konstruktion", "2026-10-05", "2026-10-30", "done"),
            # What was cancelled does not count
            ("Fertigung", "2026-11-02", "2026-12-11", "running"),
            ("Lackieren", "2026-12-14", "2027-01-15", "planned"),
        ]
        assert body["milestones"][0]["date"] == "2027-02-01"
        assert body["tasks"] == []

    def test_never_has_anything_internal(self, session_client, url, live):
        release(session_client, url, detail="subtasks")
        text = json.dumps(live[0].body)
        assert SECRET not in text
        for word in ("buffer", "supplier", "external", "note", "original", "99887", "@", "Verworfen"):
            assert word not in text, word

    def test_tasks(self, session_client, url, live, phases):
        def get_tasks(detail, **options):
            release(session_client, url, detail=detail, **options)
            return [(task["number"], task["name"]) for task in live[-1].body["tasks"]]

        assert get_tasks("tasks") == [("1", "Zeichnungen"), ("2", "Rahmen")]
        assert ("2.1", "Schweißen") in get_tasks("subtasks")
        # What has no phase of its own goes with what it belongs to
        assert live[-1].body["tasks"][-1]["phase_id"] == str(phases[1].id)
        assert get_tasks("subtasks", hidden_phases=[str(phases[1].id)]) == [("1", "Zeichnungen")]
        assert [item["name"] for item in live[-1].body["phases"]] == ["Konstruktion", "Lackieren"]

    def test_task_that_stands_for_the_whole_phase(self, session_client, url, live):
        Issue.objects.filter(name="Rahmen").update(name="fertigung ")
        release(session_client, url, detail="tasks")
        assert [(task["number"], task["name"], task["level"]) for task in live[0].body["tasks"]] == [
            ("1", "Zeichnungen", 1),
            ("2.1", "Schweißen", 1),
        ]

    def test_english(self, session_client, url, live):
        plan = release(session_client, url, language="en")
        assert [item["name"] for item in live[0].body["phases"]] == ["Design", "Production", "Painting"]
        assert live[0].body["milestones"][0]["name"] == "Delivery"
        assert live[0].body["document"]["timezone"] in ("CET", "CEST")
        assert plan["file_name"] == "Schedule_P00-000001_Rev-A.pdf"

    def test_phase_that_is_not_needed(self, session_client, url, live, project, phases):
        ProjectPhase.objects.filter(project=project, phase=phases[2]).update(is_needed=False)
        release(session_client, url)
        assert "Lackieren" not in [item["name"] for item in live[0].body["phases"]]

    def test_without_progress(self, session_client, url, live):
        release(session_client, url, shows_progress=False)
        assert live[0].body["project"]["progress"] is None
        assert live[0].body["options"] == {"shows_progress": False}

    def test_project_without_anything(self, session_client, workspace, create_user, live):
        empty = ProjectFactory(workspace=workspace, name="Neu", identifier="NEU")
        ProjectMember.objects.get_or_create(project=empty, member=create_user, defaults={"role": 20})
        url = f"/api/workspaces/{workspace.slug}/projects/{empty.id}/customer-plans/"
        assert release(session_client, url)["document_id"] == "TP-NEU"
        assert live[0].body["customer"] == {"name": "", "logo": None}


class TestRevisions:
    def test_names(self):
        assert [get_revision(number) for number in (1, 2, 26, 27, 52, 53, 702, 703)] == [
            "A",
            "B",
            "Z",
            "AA",
            "AZ",
            "BA",
            "ZZ",
            "AAA",
        ]

    def test_next_one_tells_what_has_changed(self, session_client, url, live, phases, project):
        first = release(session_client, url, page_size="A3")
        assert first["changes"] == []
        ProjectMilestone.objects.filter(project=project).update(target_date=date(2027, 2, 8))
        ProjectPhase.objects.filter(project=project, phase=phases[2]).update(end_date=date(2027, 1, 22))

        overview = session_client.get(url).json()
        assert overview["next_revision"] == "B"
        assert overview["options"]["page_size"] == "A3"
        assert len(overview["changes"]) == 2

        second = release(session_client, url, reason=" Farbe fehlte ", page_size="A3")
        assert (second["revision"], second["reason"]) == ("B", "Farbe fehlte")
        assert second["changes"] == [
            {"name": "Lackieren", "kind": "end", "before": "2027-01-15", "after": "2027-01-22"},
            {"name": "Liefertermin", "kind": "date", "before": "2027-02-01", "after": "2027-02-08"},
        ]
        assert [item["revision"] for item in live[-1].body["revisions"]] == ["B", "A"]
        overview = session_client.get(url).json()
        assert [plan["revision"] for plan in overview["plans"]] == ["B", "A"]
        assert overview["changes"] == []

    def test_added_and_removed(self):
        def schedule(*names):
            phases = [{"id": name, "name": name, "start": None, "end": "2027-01-01"} for name in names]
            return {"phases": phases, "milestones": []}

        assert get_changes(schedule("a", "b"), schedule("b", "c")) == [
            {"name": "c", "kind": "added", "before": None, "after": "2027-01-01"},
            {"name": "a", "kind": "removed", "before": None, "after": None},
        ]

    def test_milestone_of_several_days(self):
        def schedule(first, last):
            return {"phases": [], "milestones": [{"id": "m", "name": "m", "date": first, "end_date": last}]}

        before = schedule("2027-03-01", "2027-03-03")
        assert [item["kind"] for item in get_changes(before, schedule("2027-03-08", "2027-03-10"))] == ["date"]
        assert [item["kind"] for item in get_changes(before, schedule("2027-03-01", "2027-03-05"))] == ["end"]

    def test_draft_leaves_nothing_behind(self, session_client, url, live):
        response = session_client.post(f"{url}preview/", {"options": {}, "reason": "x"}, format="json")
        assert response.status_code == 200
        assert response.content == PDF
        assert "Terminplan_P00-000001_Entwurf.pdf" in response["Content-Disposition"]
        assert live[0].body["document"]["revision"] is None
        assert not CustomerPlan.objects.exists()

    def test_old_file_stays_as_it_was(self, session_client, url, live, project):
        plan = release(session_client, url)
        project.name = "Anders"
        project.save()
        response = session_client.get(f"{url}{plan['id']}/pdf/?download")
        assert response.content == PDF
        assert response["Content-Type"] == "application/pdf"
        assert response["Content-Disposition"] == 'attachment; filename="Terminplan_P00-000001_Rev-A.pdf"'
        assert session_client.get(f"{url}{plan['id']}/pdf/")["Content-Disposition"].startswith("inline")
        assert session_client.get(f"{url}{uuid4()}/pdf/").status_code == 404

    def test_nothing_is_released_without_a_file(self, session_client, url, live, monkeypatch):
        def fail(*args, **kwargs):
            raise requests.ConnectionError("no answer")

        for answer in (fail, lambda *args, **kwargs: SimpleNamespace(status_code=500, content=b"")):
            monkeypatch.setattr("plane.utils.customer_plan.requests.post", answer)
            for address in (url, f"{url}preview/"):
                response = session_client.post(address, {"options": {}}, format="json")
                assert (response.status_code, response.json()) == (503, {"code": "PDF_UNAVAILABLE"})
        assert not CustomerPlan.objects.exists()

    def test_wrong_input(self, session_client, url, live):
        for data in (
            {},
            {"options": {"language": "fr"}},
            {"options": {"detail": "everything"}},
            {"options": {"hidden_phases": ["x"]}},
            {"options": {}, "reason": "x" * 301},
        ):
            assert session_client.post(url, data, format="json").status_code == 400, data
        assert live == []


class TestAccess:
    def client(self, workspace, role, *projects):
        user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
        WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
        for project in projects:
            ProjectMember.objects.create(project=project, member=user, role=role)
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def test_guests_and_strangers(self, session_client, workspace, project, url, live):
        plan = release(session_client, url)
        for client in (self.client(workspace, 5, project), self.client(workspace, 15)):
            assert client.get(url).status_code == 403
            assert client.post(url, {"options": {}}, format="json").status_code == 403
            assert client.post(f"{url}preview/", {"options": {}}, format="json").status_code == 403
            assert client.get(f"{url}{plan['id']}/pdf/").status_code == 403
        assert self.client(workspace, 15, project).get(url).status_code == 200

    def test_file_of_another_project(self, session_client, workspace, create_user, project, url, live):
        plan = release(session_client, url)
        other = ProjectFactory(workspace=workspace, name="Other", identifier="OTH")
        ProjectMember.objects.get_or_create(project=other, member=create_user, defaults={"role": 20})
        address = f"/api/workspaces/{workspace.slug}/projects/{other.id}/customer-plans/{plan['id']}/pdf/"
        assert session_client.get(address).status_code == 404

    def test_company_line(self, session_client, workspace, project, url, live):
        address = f"/api/workspaces/{workspace.slug}/document-settings/"
        line = {"company_line": "Muster GmbH, Musterweg 1"}
        assert self.client(workspace, 15, project).patch(address, line, format="json").status_code == 403
        assert session_client.patch(address, line, format="json").json() == line
        assert session_client.get(url).json()["company_line"] == line["company_line"]
        release(session_client, url)
        assert live[0].body["document"]["company_line"] == line["company_line"]
        assert DocumentSettings.objects.count() == 1
