# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What the pages that show a phase or the milestones of all projects rely on."""

from datetime import date
from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from plane.db.models import Issue, ProjectMember, ProjectMilestone, State, User, WorkspaceMember
from plane.schmidbaur.models import IssueExtension, MilestoneExtension, Phase
from plane.tests.factories import ProjectFactory

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture
def phase(workspace):
    return Phase.objects.create(workspace=workspace, name="Assembly", short_name="AS", color="#112233", sort_order=1)


@pytest.fixture
def projects(workspace, create_user, phase):
    """Two projects, each with an open and a finished work item in the phase and one without a phase."""
    result = []
    for number in (1, 2):
        project = ProjectFactory(workspace=workspace, name=f"Project {number}", identifier=f"P{number}")
        ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
        for name, group, has_phase in (
            ("open", "unstarted", True),
            ("done", "completed", True),
            ("other", "unstarted", False),
        ):
            state, _ = State.objects.get_or_create(
                project=project, group=group, defaults={"name": group, "color": "#888"}
            )
            issue = Issue.objects.create(project=project, name=f"{name} {number}", state=state)
            if has_phase:
                IssueExtension.objects.update_or_create(issue=issue, defaults={"phase": phase})
        result.append(project)
    return result


def client_of_member(workspace, *projects):
    user = User.objects.create(email=f"{uuid4().hex}@plane.so", username=uuid4().hex)
    WorkspaceMember.objects.create(workspace=workspace, member=user, role=15)
    for project in projects:
        ProjectMember.objects.create(project=project, member=user, role=15)
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def test_open_work_items_of_a_phase(session_client, workspace, projects, phase):
    params = {"phase": str(phase.id), "state_group": "backlog,unstarted,started", "per_page": 500}
    url = f"/api/workspaces/{workspace.slug}/issues/"
    names = [item["name"] for item in session_client.get(url, params).json()["results"]]
    assert sorted(names) == ["open 1", "open 2"]
    # Only from projects someone is a member of
    client = client_of_member(workspace, projects[1])
    assert [item["name"] for item in client.get(url, params).json()["results"]] == ["open 2"]


def test_milestones_of_all_projects(session_client, workspace, projects, create_user, django_assert_max_num_queries):
    for project in projects:
        for name in ("Delivery", "Approval"):
            milestone = ProjectMilestone.objects.create(
                workspace=workspace,
                project=project,
                name=name,
                target_date=date(2027, 5, 4),
                original_target_date=date(2027, 5, 4),
                owner=create_user,
            )
            if name == "Delivery":
                MilestoneExtension.objects.create(milestone=milestone, kind="delivery")
    url = f"/api/workspaces/{workspace.slug}/milestones/"
    with django_assert_max_num_queries(12):
        rows = session_client.get(url).json()
    assert len(rows) == 4
    assert {row["project_id"] for row in rows if row["kind"] == "delivery"} == {str(item.id) for item in projects}
    assert "history" not in rows[0]
    rows = client_of_member(workspace, projects[1]).get(url).json()
    assert {row["project_id"] for row in rows} == {str(projects[1].id)}
