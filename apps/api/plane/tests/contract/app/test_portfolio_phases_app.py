# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date, timedelta

import pytest

from plane.db.models import Issue, IssueRelation, ProjectMember, ProjectMilestone, State
from plane.schmidbaur.models import Customer, IssueExtension, MilestoneExtension, Phase, ProjectExtension
from plane.tests.factories import ProjectFactory

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

TODAY = date.today()


@pytest.fixture
def phases(workspace):
    return [
        Phase.objects.create(workspace=workspace, name=name, short_name=name[:2], color="#112233", sort_order=order)
        for order, name in enumerate(("Design", "Production", "Shipping"))
    ]


@pytest.fixture
def make_project(workspace, create_user):
    def make(name, identifier, delivery_in=None):
        project = ProjectFactory(workspace=workspace, name=name, identifier=identifier)
        ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
        if delivery_in is not None:
            day = TODAY + timedelta(days=delivery_in)
            milestone = ProjectMilestone.objects.create(
                workspace=workspace,
                project=project,
                name="Delivery",
                target_date=day,
                original_target_date=day,
                owner=create_user,
            )
            MilestoneExtension.objects.create(milestone=milestone, kind="delivery")
        return project

    return make


def add_issue(project, phase, first, last, group="unstarted", **data):
    state, _ = State.objects.get_or_create(project=project, group=group, defaults={"name": group, "color": "#888"})
    issue = Issue.objects.create(
        project=project,
        name=f"{group} {first}",
        state=state,
        start_date=TODAY + timedelta(days=first),
        target_date=TODAY + timedelta(days=last),
        **data,
    )
    IssueExtension.objects.update_or_create(issue=issue, defaults={"phase": phase})
    return issue


@pytest.fixture
def get(session_client, workspace):
    def read(**params):
        response = session_client.get(f"/api/workspaces/{workspace.slug}/portfolio/", params)
        assert response.status_code == 200, response.content
        return response.json()["results"]

    return read


def test_phases_with_period_and_progress(get, make_project, phases):
    project = make_project("Container", "CON", 30)
    add_issue(project, phases[0], -20, -11, "completed")
    parent = add_issue(project, phases[1], -10, 9)
    add_issue(project, phases[1], -10, -1, "completed", parent=parent)
    add_issue(project, phases[1], 0, 9, parent=parent)
    [row] = get()
    assert [(item["phase_id"], item["progress"]) for item in row["phases"]] == [
        (str(phases[0].id), 100),
        (str(phases[1].id), 50),
    ]
    assert row["phases"][1]["start_date"] == str(TODAY - timedelta(days=10))
    assert row["phases"][1]["end_date"] == str(TODAY + timedelta(days=9))
    assert row["current_phase_id"] == str(phases[1].id)
    assert row["next_delivery"]["target_date"] == str(TODAY + timedelta(days=30))
    assert row["health"] == {"level": "green", "reasons": []}


def test_the_traffic_light_has_a_reason(get, make_project, phases):
    project = make_project("Late", "LAT", 5)
    issue = add_issue(project, phases[0], -9, -2)
    [row] = get()
    named = {"count": 1, "issues": [{"id": str(issue.id), "name": issue.name}]}
    assert row["health"] == {"level": "yellow", "reasons": [{"kind": "tasks_overdue", **named}]}

    # A delivery that cannot be met is worse
    issue.target_date = TODAY + timedelta(days=8)
    issue.save()
    ProjectMilestone.objects.get(project=project).issues.set([issue])
    [row] = get()
    assert row["health"]["level"] == "red"
    [reason] = row["health"]["reasons"]
    assert (reason["kind"], reason["name"], reason["reason"]["days"]) == ("milestone_at_risk", "Delivery", 3)

    issue.state = State.objects.create(project=project, name="Done", group="completed", color="#888")
    issue.save()
    ProjectMilestone.objects.filter(project=project).update(completed_at="2026-01-01T10:00:00Z")
    [row] = get()
    assert row["health"] == {"level": "done", "reasons": []}
    assert (row["current_phase_id"], row["next_delivery"]) == (None, None)


def test_broken_dependencies_and_blocked_tasks_are_yellow(get, make_project, phases):
    project = make_project("Conflict", "CNF")
    before, after = add_issue(project, phases[0], 1, 9), add_issue(project, phases[0], 5, 12)
    IssueRelation.objects.create(project=project, issue=before, related_issue=after, relation_type="finish_to_start")
    before.state = State.objects.create(project=project, name="Stop", group="started", color="#888", is_blocked=True)
    before.save()
    [row] = get()
    assert row["health"]["level"] == "yellow"
    assert [(item["kind"], item["issues"][0]["id"]) for item in row["health"]["reasons"]] == [
        ("tasks_conflict", str(after.id)),
        ("tasks_blocked", str(before.id)),
    ]


def test_sort_filter_and_search(get, workspace, make_project, phases):
    make_project("A without a date", "AWD")
    late, soon = make_project("B late", "BLA", 90), make_project("C soon", "CSO", 3)
    add_issue(late, phases[2], 0, 5)
    customer = Customer.objects.create(workspace=workspace, name="Sample Works")
    ProjectExtension.objects.create(project=soon, customer=customer, kind="cabinet", number_systems="P02-0815")

    def names(**params):
        return [row["name"] for row in get(**params)]

    assert names(sort="delivery") == ["C soon", "B late", "A without a date"]
    assert names() == ["A without a date", "B late", "C soon"]
    for params in (
        {"customer_id": str(customer.id)},
        {"kind": "cabinet"},
        {"search": "0815"},
        {"search": "sample"},
        {"search": "cso"},
    ):
        assert names(**params) == ["C soon"], params
    assert names(phase_id=str(phases[2].id)) == ["B late"]


def test_many_projects_need_no_more_queries(get, make_project, phases, django_assert_max_num_queries):
    for number in range(50):
        project = make_project(f"Project {number}", f"P{number}", number)
        add_issue(project, phases[number % 3], 0, number)
    with django_assert_max_num_queries(25):
        assert len(get(sort="delivery")) == 50


def test_shown_kinds_are_saved(session_client, workspace):
    url = f"/api/workspaces/{workspace.slug}/project-overview-preferences/"
    session_client.patch(url, {"gantt_zoom": "week"}, format="json")
    assert "milestone_kinds" not in session_client.get(url).json()
    for kinds in (["delivery"], []):
        assert (
            session_client.patch(url, {"milestone_kinds": kinds, "sort": "delivery"}, format="json").status_code == 200
        )
        saved = session_client.get(url).json()
        assert (saved["milestone_kinds"], saved["gantt_zoom"]) == (kinds, "week")
    assert session_client.patch(url, {"milestone_kinds": ["party"]}, format="json").status_code == 400
