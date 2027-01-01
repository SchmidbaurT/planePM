# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from plane.db.models import (
    Issue,
    IssueAssignee,
    IssueRelation,
    ProjectMember,
    ProjectMilestone,
    State,
    User,
    WorkspaceMember,
)
from plane.schmidbaur.models import (
    IssueExtension,
    Meeting,
    MeetingDecision,
    MeetingProject,
    MeetingTopic,
    MilestoneExtension,
    Phase,
)
from plane.tests.factories import ProjectFactory
from plane.utils.customer_plan import read_schedule
from plane.utils.meeting import compare

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture
def today():
    return timezone.localdate()


@pytest.fixture
def url(workspace):
    return f"/api/workspaces/{workspace.slug}/meetings/"


@pytest.fixture
def phase(workspace):
    return Phase.objects.create(workspace=workspace, name="Fertigung", short_name="FE", color="#112233", sort_order=1)


def add_project(workspace, user, name="Container", identifier="CON", role=20):
    project = ProjectFactory(workspace=workspace, name=name, identifier=identifier)
    ProjectMember.objects.update_or_create(project=project, member=user, defaults={"role": role})
    for group in ("unstarted", "started", "completed", "cancelled"):
        State.objects.create(project=project, workspace=workspace, name=group, group=group)
    return project


@pytest.fixture
def project(workspace, create_user):
    return add_project(workspace, create_user)


def add_task(project, name, start=None, end=None, group="unstarted", person=None, phase=None, parent=None, **own):
    issue = Issue.objects.create(
        project=project,
        workspace=project.workspace,
        name=name,
        state=State.objects.get(project=project, group=group),
        start_date=start,
        target_date=end,
        parent=parent,
    )
    IssueExtension.objects.update_or_create(issue=issue, defaults={"phase": phase, **own})
    if person:
        IssueAssignee.objects.create(issue=issue, assignee=person, project=project, workspace=project.workspace)
    return issue


def add_milestone(project, name, day, kind="standard", owner=None, **own):
    milestone = ProjectMilestone.objects.create(
        project=project,
        workspace=project.workspace,
        name=name,
        target_date=day,
        original_target_date=day,
        owner=owner or User.objects.first(),
    )
    MilestoneExtension.objects.create(milestone=milestone, kind=kind, **own)
    return milestone


def get_project(client, url, project):
    response = client.get(f"{url}current/")
    assert response.status_code == 200, response.content
    return next(item for item in response.json()["projects"] if item["id"] == str(project.id))


def get_kinds(entry):
    return [(item["kind"], item["name"]) for item in entry["problems"]]


def close(client, url):
    response = client.post(f"{url}current/close/")
    assert response.status_code == 201, response.content
    return response.json()


class TestProblems:
    def test_everything_that_is_critical(self, session_client, url, project, create_user, today):
        add_milestone(project, "Freigabe", today - timedelta(days=3), owner=create_user)
        add_milestone(project, "Liefertermin", today + timedelta(days=60), "delivery", owner=create_user)
        add_task(project, "Zu spät", today - timedelta(days=9), today - timedelta(days=4), person=create_user)
        lacquer = {"execution": "external", "supplier": "Muster GmbH"}
        add_task(
            project,
            "Verzinken",
            today - timedelta(days=9),
            today + timedelta(days=5),
            returns_on=today - timedelta(days=1),
            **lacquer,
        )
        back = add_task(
            project,
            "Pulvern",
            today,
            today + timedelta(days=1),
            person=create_user,
            returns_on=today + timedelta(days=8),
            **lacquer,
        )
        next_one = add_task(
            project, "Montieren", today + timedelta(days=4), today + timedelta(days=9), person=create_user
        )
        IssueRelation.objects.create(
            issue=back,
            related_issue=next_one,
            relation_type="finish_to_start",
            project=project,
            workspace=project.workspace,
        )
        entry = get_project(session_client, url, project)
        assert get_kinds(entry) == [
            ("milestone_overdue", "Freigabe"),
            ("external_overdue", "Verzinken"),
            ("task_overdue", "Zu spät"),
            ("external_too_late", "Pulvern"),
        ]
        first, external, late, waiting = entry["problems"]
        assert (first["is_red"], first["days"]) == (True, 3)
        assert (external["supplier"], external["days"]) == ("Muster GmbH", 1)
        assert late["days"] == 4 and len(late["people"]) == 1
        assert waiting["follower"]["name"] == "Montieren"

    def test_same_as_the_project_overview(self, session_client, workspace, url, project, today):
        parent = add_task(project, "Alles", today - timedelta(days=9), today - timedelta(days=1))
        add_task(project, "Teil", today - timedelta(days=9), today - timedelta(days=1), parent=parent)
        overview = session_client.get(f"/api/workspaces/{workspace.slug}/portfolio/").json()["results"][0]
        entry = get_project(session_client, url, project)
        assert entry["health"] == overview["health"]
        # What holds the overdue one is not named as well
        assert get_kinds(entry) == [("task_overdue", "Teil")]
        assert "problems" not in overview

    def test_gaps(self, session_client, url, project, create_user, today):
        add_task(project, "Bald", today + timedelta(days=3), today + timedelta(days=5))
        add_task(project, "Viel später", today + timedelta(days=90), today + timedelta(days=95))
        add_task(project, "Ohne Termin", person=create_user)
        gaps = get_project(session_client, url, project)["gaps"]
        assert [item["name"] for item in gaps["without_people"]] == ["Bald"]
        assert [item["name"] for item in gaps["without_dates"]] == ["Ohne Termin"]
        assert gaps["is_delivery_missing"] is True

    def test_next_two_weeks(self, session_client, url, project, create_user, today):
        add_task(project, "Start", today + timedelta(days=14), today + timedelta(days=20))
        add_task(project, "Danach", today + timedelta(days=15), today + timedelta(days=20))
        add_milestone(project, "Abnahme", today + timedelta(days=2), "visit")
        upcoming = get_project(session_client, url, project)["upcoming"]
        assert [(item["kind"], item["name"]) for item in upcoming] == [
            ("milestone", "Abnahme"),
            ("task_starts", "Start"),
        ]

    def test_most_critical_project_first(self, session_client, url, workspace, create_user, project, today):
        quiet = add_project(workspace, create_user, "Anfang", "ANF")
        add_task(quiet, "Später", today + timedelta(days=3), today + timedelta(days=9), person=create_user)
        add_milestone(project, "Liefertermin", today - timedelta(days=1), "delivery")
        # Nothing is planned here
        add_project(workspace, create_user, "Leer", "LEE")
        names = [item["name"] for item in session_client.get(f"{url}current/").json()["projects"]]
        assert names == ["Container", "Anfang"]


class TestChanges:
    def test_since_the_last_meeting(self, session_client, url, project, phase, create_user, today):
        task = add_task(project, "Schweißen", today, today + timedelta(days=5), person=create_user, phase=phase)
        add_task(project, "Kanten", today, today + timedelta(days=5), person=create_user, phase=phase)
        delivery = add_milestone(project, "Liefertermin", today + timedelta(days=30), "delivery")
        step = add_milestone(project, "Freigabe", today + timedelta(days=3))
        assert get_project(session_client, url, project)["changes"] is None
        close(session_client, url)
        assert get_project(session_client, url, project)["changes"] == {
            "is_new": False,
            "dates": [],
            "reached": [],
            "finished": [],
            "progress_before": 0,
            "level_before": "green",
        }

        moved = today + timedelta(days=37)
        ProjectMilestone.objects.filter(pk=delivery.pk).update(target_date=moved)
        ProjectMilestone.objects.filter(pk=step.pk).update(completed_at=timezone.now())
        Issue.objects.filter(name="Kanten").update(target_date=today + timedelta(days=8))
        task.state = State.objects.get(project=project, group="completed")
        task.save()
        changes = get_project(session_client, url, project)["changes"]
        assert changes["reached"] == ["Freigabe"]
        assert changes["finished"] == ["Schweißen"]
        assert [(item["name"], item["kind"], item["after"]) for item in changes["dates"]] == [
            ("Liefertermin", "date", moved.isoformat()),
            ("Fertigung", "end", (today + timedelta(days=8)).isoformat()),
        ]
        assert get_project(session_client, url, project)["progress"] > 0

    def test_new_project(self, session_client, url, workspace, project, create_user, today):
        close(session_client, url)
        new = add_project(workspace, create_user, "Neu", "NEU")
        add_task(new, "Anfang", today, today)
        assert get_project(session_client, url, new)["changes"]["is_new"] is True

    def test_first_task_of_a_phase_is_no_moved_date(self):
        before = {"progress": 0, "phases": [], "milestones": []}
        phase = {"id": "p", "name": "p", "start": "2027-01-01", "end": "2027-01-08", "progress": 0}
        assert compare(before, {**before, "phases": [phase]})["dates"] == []

    def test_project_of_others_is_compared_too(self, session_client, url, workspace, project, create_user, today):
        """Whoever closes the meeting does not have to belong to all projects."""
        other = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
        WorkspaceMember.objects.create(workspace=workspace, member=other, role=15)
        theirs = add_project(workspace, other, "Ihres", "IHR", role=15)
        ProjectMember.objects.filter(project=theirs).exclude(member=other).delete()
        add_milestone(theirs, "Liefertermin", today + timedelta(days=9), "delivery")
        add_task(theirs, "Arbeit", today, today)
        close(session_client, url)
        client = APIClient()
        client.force_authenticate(user=other)
        assert get_project(client, url, theirs)["changes"]["is_new"] is False


class TestNotes:
    def test_note_and_turn(self, session_client, url, project, today):
        add_task(project, "Arbeit", today, today)
        address = f"{url}current/projects/{project.id}/"
        assert session_client.patch(address, {"note": "Läuft"}, format="json").json()["note"] == "Läuft"
        assert session_client.patch(address, {"is_discussed": True}, format="json").status_code == 200
        entry = get_project(session_client, url, project)
        assert (entry["note"], entry["is_discussed"]) == ("Läuft", True)
        assert entry["note_by"]
        assert Meeting.objects.count() == 1
        # The next one starts with an empty sheet
        close(session_client, url)
        entry = get_project(session_client, url, project)
        assert (entry["note"], entry["is_discussed"]) == ("", False)
        assert session_client.get(f"{url}current/").json()["number"] == 2

    def test_topics_come_back_until_they_are_done(self, session_client, url, project, today):
        add_task(project, "Arbeit", today, today)
        about = {"text": "Kran bestellen", "project_id": str(project.id)}
        topic = session_client.post(f"{url}topics/", about, format="json").json()
        session_client.post(f"{url}topics/", {"text": "Urlaub"}, format="json")
        close(session_client, url)
        assert [item["text"] for item in get_project(session_client, url, project)["topics"]] == ["Kran bestellen"]
        address = f"{url}topics/{topic['id']}/"
        assert session_client.patch(address, {"is_done": True}, format="json").json()["is_done"] is True
        # Still on the screen in this meeting, and gone in the next
        assert get_project(session_client, url, project)["topics"][0]["is_done"] is True
        close(session_client, url)
        assert get_project(session_client, url, project)["topics"] == []
        assert [item["text"] for item in session_client.get(f"{url}current/").json()["topics"]] == ["Urlaub"]
        # It is part of the minutes now
        assert session_client.patch(address, {"is_done": False}, format="json").status_code == 404
        assert session_client.delete(address).status_code == 404

    def test_decisions(self, session_client, url, project, create_user, today):
        done = add_task(project, "Erledigt", today, today, person=create_user)
        late = add_task(project, "Nachfragen", today, today, person=create_user)
        for issue in (done, late, late):
            data = {"issue_id": str(issue.id)}
            assert session_client.post(f"{url}decisions/", data, format="json").status_code == 204
        entry = get_project(session_client, url, project)
        assert [(item["name"], item["is_new"]) for item in entry["decisions"]] == [
            ("Erledigt", True),
            ("Nachfragen", True),
        ]
        # They have a list of their own
        assert entry["upcoming"] == []
        close(session_client, url)
        done.state = State.objects.get(project=project, group="completed")
        done.save()
        Issue.objects.filter(pk=late.pk).update(target_date=today - timedelta(days=2))
        entry = get_project(session_client, url, project)
        assert [(item["name"], item["is_done"], item["is_overdue"]) for item in entry["decisions"]] == [
            ("Nachfragen", False, True),
            ("Erledigt", True, False),
        ]
        assert get_kinds(entry) == [("decision_overdue", "Nachfragen")]
        # What was done is told once
        close(session_client, url)
        assert len(get_project(session_client, url, project)["decisions"]) == 1

    def test_decisions_do_not_change_the_progress(self, session_client, url, project, today):
        add_task(project, "Halb", today, today)
        add_task(project, "Fertig", today, today, group="completed")
        issue = add_task(project, "Nachfragen", today, today + timedelta(days=20))
        assert get_project(session_client, url, project)["progress"] < 50
        session_client.post(f"{url}decisions/", {"issue_id": str(issue.id)}, format="json")
        assert get_project(session_client, url, project)["progress"] == 50

    def test_decisions_are_not_for_customers(self, session_client, url, project, today):
        issue = add_task(project, "Preis nachverhandeln", today, today)
        assert [task["name"] for task in read_schedule(project)["tasks"]] == ["Preis nachverhandeln"]
        session_client.post(f"{url}decisions/", {"issue_id": str(issue.id)}, format="json")
        assert read_schedule(project)["tasks"] == []

    def test_wrong_input(self, session_client, url, project):
        for address, data in (
            ("topics/", {"text": " "}),
            ("topics/", {"text": "x" * 501}),
            ("decisions/", {"issue_id": "x"}),
            (f"current/projects/{project.id}/", {"note": "x" * 4001}),
        ):
            method = session_client.patch if "current" in address else session_client.post
            assert method(f"{url}{address}", data, format="json").status_code == 400, address
        assert session_client.post(f"{url}decisions/", {"issue_id": str(uuid4())}, format="json").status_code == 404
        assert not Meeting.objects.exists()


class TestMinutes:
    def test_stay_as_they_were(self, session_client, url, project, today):
        add_task(project, "Alter Name", today - timedelta(days=5), today - timedelta(days=2))
        session_client.patch(f"{url}current/", {"participants": "Anna, Ben"}, format="json")
        meeting = close(session_client, url)
        Issue.objects.update(name="Neuer Name")
        minutes = session_client.get(f"{url}{meeting['id']}/").json()
        assert minutes["projects"][0]["problems"][0]["name"] == "Alter Name"
        assert minutes["meeting"]["participants"] == "Anna, Ben"
        assert [item["number"] for item in session_client.get(url).json()] == [1]

    def test_reopen(self, session_client, url, project, today):
        add_task(project, "Arbeit", today, today)
        session_client.patch(f"{url}current/projects/{project.id}/", {"note": "Läuft"}, format="json")
        meeting = close(session_client, url)
        # An empty next one does not matter
        session_client.patch(f"{url}current/", {"participants": "Anna"}, format="json")
        assert session_client.post(f"{url}{meeting['id']}/reopen/").status_code == 204
        assert get_project(session_client, url, project)["note"] == "Läuft"
        assert session_client.get(url).json() == []
        meeting = close(session_client, url)
        session_client.patch(f"{url}current/projects/{project.id}/", {"note": "Neu"}, format="json")
        response = session_client.post(f"{url}{meeting['id']}/reopen/")
        assert (response.status_code, response.json()["code"]) == (409, "NEXT_MEETING_STARTED")

    def test_only_one_is_open(self, workspace):
        Meeting.objects.create(workspace=workspace, number=1)
        with pytest.raises(IntegrityError), transaction.atomic():
            Meeting.objects.create(workspace=workspace, number=2)

    def test_pdf(self, session_client, url, project, today, monkeypatch, settings):
        settings.LIVE_INTERNAL_URL = "http://live.test/live"
        bodies = []

        def post(address, json, headers, timeout):
            bodies.append((address, json))
            return SimpleNamespace(status_code=200, content=b"%PDF")

        monkeypatch.setattr("plane.utils.live_pdf.requests.post", post)
        add_task(project, "Zu spät", today - timedelta(days=5), today - timedelta(days=2))
        response = session_client.get(f"{url}current/pdf/")
        assert response.status_code == 200
        assert "Besprechungsunterlage_" in response["Content-Disposition"]
        meeting = close(session_client, url)
        response = session_client.get(f"{url}{meeting['id']}/pdf/?download")
        assert response["Content-Disposition"].startswith('attachment; filename="Besprechungsprotokoll_')
        assert [body["is_minutes"] for _, body in bodies] == [False, True]
        assert bodies[0][0] == "http://live.test/live/meeting-pdf/"
        assert bodies[1][1]["projects"][0]["problems"][0]["name"] == "Zu spät"


class TestAccess:
    def client(self, workspace, role, *projects):
        user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
        WorkspaceMember.objects.create(workspace=workspace, member=user, role=role)
        for project in projects:
            ProjectMember.objects.create(project=project, member=user, role=role)
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def test_guests_have_no_access(self, session_client, workspace, url, project):
        meeting = close(session_client, url)
        client = self.client(workspace, 5, project)
        for address in ("", "current/", f"{meeting['id']}/", f"{meeting['id']}/pdf/", "current/pdf/"):
            assert client.get(f"{url}{address}").status_code == 403, address
        for address in ("current/close/", "topics/", "decisions/", f"{meeting['id']}/reopen/"):
            assert client.post(f"{url}{address}", {}, format="json").status_code == 403, address

    def test_only_own_projects(self, session_client, workspace, url, project, today):
        issue = add_task(project, "Geheim", today - timedelta(days=5), today - timedelta(days=2))
        topic = session_client.post(
            f"{url}topics/", {"text": "Geheimes Thema", "project_id": str(project.id)}, format="json"
        ).json()
        client = self.client(workspace, 15)
        assert "Geheim" not in client.get(f"{url}current/").content.decode()
        assert client.get(f"{url}current/").json()["other_project_count"] >= 0
        note = client.patch(f"{url}current/projects/{project.id}/", {"note": "x"}, format="json")
        about = client.post(f"{url}topics/", {"text": "x", "project_id": str(project.id)}, format="json")
        decision = client.post(f"{url}decisions/", {"issue_id": str(issue.id)}, format="json")
        done = client.patch(f"{url}topics/{topic['id']}/", {"is_done": True}, format="json")
        assert [answer.status_code for answer in (note, about, decision, done)] == [404] * 4
        meeting = close(session_client, url)
        assert client.get(f"{url}{meeting['id']}/").json()["projects"] == []
        assert not MeetingProject.objects.exists() and not MeetingDecision.objects.exists()
        assert MeetingTopic.objects.get().done_in is None
