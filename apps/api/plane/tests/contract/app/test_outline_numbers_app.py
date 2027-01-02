# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from plane.db.models import Issue, ProjectMember, State, User, WorkspaceMember
from plane.schmidbaur.models import IssueExtension
from plane.tests.factories import ProjectFactory
from plane.utils.outline_numbers import outline_numbers
from plane.utils.phases import create_default_phases

pytestmark = [
    pytest.mark.contract,
    pytest.mark.django_db(transaction=True),
    pytest.mark.usefixtures("resource_database_guard"),
]


@pytest.fixture
def project(workspace, create_user):
    project = ProjectFactory(workspace=workspace, name="Container", identifier="CON")
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    State.objects.create(project=project, name="Open", group="unstarted", color="#888", default=True)
    return project


@pytest.fixture
def url(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/"


def add(project, name, order, parent=None, phase=None, **values):
    issue = Issue.objects.create(project=project, name=name, parent=parent, **values)
    # A new work item is put at the end when it is created
    Issue.objects.filter(pk=issue.pk).update(sort_order=order)
    if phase:
        IssueExtension.objects.update_or_create(issue=issue, defaults={"phase": phase})
    return issue


def numbers(project):
    names = dict(Issue.all_objects.filter(project=project).values_list("id", "name"))
    return {names[issue_id]: number for issue_id, number in outline_numbers([project.id]).items()}


class TestNumbers:
    def test_phase_order_and_four_levels(self, workspace, project):
        create_default_phases(workspace)
        first, second = workspace.phases.order_by("sort_order")[:2]
        late = add(project, "late", 1, phase=second)
        early = add(project, "early", 2, phase=first)
        add(project, "without", 0)
        parent = late
        for level in ("a", "b", "c"):
            parent = add(project, level, 5, parent)
        add(project, "before a", 4, late, phase=second)
        assert numbers(project) == {
            "early": "1",
            "late": "2",
            "before a": "2.1",
            "a": "2.2",
            "b": "2.2.1",
            "c": "2.2.1.1",
            "without": "3",
        }
        assert early.id

    def test_no_gaps_after_moving_deleting_and_archiving(self, project):
        one, two = add(project, "one", 1), add(project, "two", 2)
        parts = [add(project, f"part {n}", n, one) for n in (1, 2, 3)]
        assert numbers(project)["part 3"] == "1.3"
        parts[0].delete()
        assert (numbers(project)["part 2"], numbers(project)["part 3"]) == ("1.1", "1.2")
        Issue.objects.filter(pk=parts[1].pk).update(parent=two)
        assert (numbers(project)["part 2"], numbers(project)["part 3"]) == ("2.1", "1.1")
        Issue.objects.filter(pk=parts[2].pk).update(sort_order=0, parent=two)
        assert (numbers(project)["part 3"], numbers(project)["part 2"]) == ("2.1", "2.2")
        # What belongs to something archived moves up instead of disappearing
        Issue.objects.filter(pk=two.pk).update(archived_at=timezone.now().date())
        assert numbers(project) == {"part 3": "1", "one": "2", "part 2": "3"}

    def test_ten_comes_after_nine(self, session_client, project, url):
        parent = add(project, "parent", 1)
        for number in range(1, 13):
            add(project, f"part {number:02}", number, parent)
        add(project, "last", 2)
        for order_by, expected in (
            ("outline_number", ["parent", *(f"part {n:02}" for n in range(1, 13)), "last"]),
            ("-outline_number", ["last", *(f"part {n:02}" for n in range(12, 0, -1)), "parent"]),
        ):
            rows = session_client.get(f"{url}issues/", {"order_by": order_by, "sub_issue": "true"}).json()["results"]
            assert [row["name"] for row in rows] == expected
        assert numbers(project)["part 12"] == "1.12"
        grouped = session_client.get(
            f"{url}issues/", {"order_by": "outline_number", "group_by": "priority", "sub_issue": "true"}
        )
        assert [row["name"] for row in grouped.json()["results"]["none"]["results"]][:2] == ["parent", "part 01"]


class TestShownAndFound:
    def test_list_of_a_project(self, session_client, workspace, project, url):
        issue = add(project, "one", 1)
        part = add(project, "part", 1, issue)
        assert session_client.get(f"{url}outline-numbers/").json() == {str(issue.id): "1", str(part.id): "1.1"}
        guest = User.objects.create(email="guest@example.com", username="guest")
        WorkspaceMember.objects.create(workspace=workspace, member=guest, role=5)
        ProjectMember.objects.create(project=project, member=guest, role=5)
        Issue.objects.filter(pk=part.pk).update(created_by=guest)
        client = APIClient()
        client.force_authenticate(guest)
        assert client.get(f"{url}outline-numbers/").json() == {str(part.id): "1.1"}
        other = User.objects.create(email="other@example.com", username="other")
        WorkspaceMember.objects.create(workspace=workspace, member=other, role=15)
        client.force_authenticate(other)
        assert client.get(f"{url}outline-numbers/").status_code == 403

    def test_search_finds_number_and_id(self, session_client, workspace, project, url):
        issue = add(project, "one", 1)
        for number in (1, 2):
            part = add(project, f"part {number}", number, issue)
        everywhere = f"/api/workspaces/{workspace.slug}/search/"

        def found(search):
            params = {"search": search, "workspace_search": "true"}
            return {row["name"] for row in session_client.get(everywhere, params).json()["results"]["issue"]}

        # Not the ones with the IDs CON-1 and CON-2
        assert found("1.2") == found(" 1.2 ") == {"part 2"}
        assert found(f"{part.sequence_id}") >= {"part 2"}
        assert found("9.9") == set()
        rows = session_client.get(f"{url}search-issues/", {"search": "1.2", "workspace_search": "false"}).json()
        assert {row["name"] for row in rows} == {"part 2"}
