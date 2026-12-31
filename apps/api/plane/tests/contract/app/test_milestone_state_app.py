# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date, timedelta

import pytest

from plane.db.models import Issue, IssueRelation, ProjectMember, ProjectMilestone, State
from plane.schmidbaur.models import MilestoneExtension
from plane.tests.factories import ProjectFactory

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

DAY = date.today() + timedelta(days=30)


@pytest.fixture
def project(workspace, create_user):
    project = ProjectFactory(workspace=workspace, name="Container", identifier="CON")
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    return project


@pytest.fixture
def make_issue(project):
    states = {
        group: State.objects.create(project=project, name=group, group=group, color="#888")
        for group in ("started", "completed")
    }

    def make(name, first, last, group="started", **data):
        return Issue.objects.create(
            project=project,
            name=name,
            state=states[group],
            start_date=DAY + timedelta(days=first),
            target_date=DAY + timedelta(days=last),
            **data,
        )

    return make


@pytest.fixture
def milestone(workspace, project, create_user):
    return ProjectMilestone.objects.create(
        workspace=workspace,
        project=project,
        name="Delivery",
        target_date=DAY,
        original_target_date=DAY,
        owner=create_user,
    )


@pytest.fixture
def get(session_client, workspace):
    def read():
        [row] = session_client.get(f"/api/workspaces/{workspace.slug}/milestones/").json()
        return row

    return read


def relate(project, before, after, relation_type="finish_to_start"):
    source, target = (after, before) if relation_type == "blocked_by" else (before, after)
    IssueRelation.objects.create(project=project, issue=source, related_issue=target, relation_type=relation_type)


def test_open_as_long_as_everything_fits(get, milestone, make_issue):
    assert (get()["state"], get()["reasons"], get()["issues"]) == ("open", [], [])
    milestone.issues.set([make_issue("Packing", -5, 0), make_issue("Test", -9, -7, "completed")])
    row = get()
    assert (row["state"], row["reason_count"]) == ("open", 0)
    assert [(issue["name"], issue["is_done"]) for issue in row["issues"]] == [("Packing", False), ("Test", True)]


def test_at_risk_when_a_work_item_ends_later(get, milestone, make_issue):
    parent = make_issue("Assembly", -5, 4)
    child = make_issue("Doors", 0, 4, parent=parent)
    make_issue("Done", 0, 9, "completed", parent=parent)
    make_issue("Of another milestone", 0, 9)
    milestone.issues.set([parent])
    row = get()
    # Only the child is named, the parent just ends with it
    assert (row["state"], row["reason_count"]) == ("at_risk", 1)
    [reason] = row["reasons"]
    assert (reason["kind"], reason["issue"]["id"], reason["days"]) == ("late", str(child.id), 4)

    # It fits into a period that takes longer
    MilestoneExtension.objects.create(milestone=milestone, kind="visit", end_date=DAY + timedelta(days=4))
    assert get()["state"] == "open"


@pytest.mark.parametrize("relation_type", ["finish_to_start", "blocked_by"])
def test_at_risk_when_a_dependency_is_broken(get, project, milestone, make_issue, relation_type):
    painting, assembly = make_issue("Painting", -9, -4), make_issue("Assembly", -6, -1)
    relate(project, painting, assembly, relation_type)
    milestone.issues.set([assembly])
    row = get()
    assert row["state"] == "at_risk"
    [reason] = row["reasons"]
    assert (reason["kind"], reason["issue"]["name"], reason["waits_for"]["name"]) == (
        "dependency",
        "Assembly",
        "Painting",
    )
    # The dates of what is done do not matter any more
    painting.state = State.objects.get(project=project, group="completed")
    painting.save()
    assert get()["state"] == "open"


def test_reached_and_overdue_come_first(get, milestone, make_issue, create_user):
    milestone.issues.set([make_issue("Packing", 0, 9)])
    milestone.target_date = date.today() - timedelta(days=1)
    milestone.save()
    row = get()
    assert (row["state"], row["reason_count"]) == ("overdue", 1)
    milestone.completed_at, milestone.completed_by = "2026-01-01T10:00:00Z", create_user
    milestone.save()
    assert (get()["state"], get()["reasons"]) == ("reached", [])


def test_many_milestones_need_no_more_queries(
    session_client, workspace, project, create_user, make_issue, django_assert_max_num_queries
):
    for number in range(20):
        item = ProjectMilestone.objects.create(
            workspace=workspace,
            project=project,
            name=str(number),
            target_date=DAY,
            original_target_date=DAY,
            owner=create_user,
        )
        item.issues.set([make_issue(f"Task {index}", 0, index) for index in range(5)])
    with django_assert_max_num_queries(13):
        rows = session_client.get(f"/api/workspaces/{workspace.slug}/milestones/").json()
    assert {(row["reason_count"], len(row["reasons"])) for row in rows} == {(4, 3)}
