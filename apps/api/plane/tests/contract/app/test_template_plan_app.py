# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date, timedelta

import pytest

from plane.db.models import (
    Issue,
    IssueRelation,
    IssueResourceRequirement,
    Project,
    ProjectMember,
    ProjectMilestone,
    ProjectTemplate,
    State,
    WorkspaceResource,
)
from plane.schmidbaur.models import (
    IssueExtension,
    MilestoneExtension,
    ProjectExtension,
    RelationExtension,
)
from plane.tests.factories import ProjectFactory
from plane.utils.phases import create_default_phases
from plane.utils.project_templates import capture_project_template
from plane.utils.scheduling import Span, add_workdays, count_workdays, has_date_conflict, is_workday, with_buffer
from plane.utils.work_calendar import get_days_off

pytestmark = [
    pytest.mark.contract,
    pytest.mark.django_db(transaction=True),
    pytest.mark.usefixtures("resource_database_guard"),
]

TASKS = 60
FIRST = date(2026, 3, 2)


@pytest.fixture
def source(workspace, create_user):
    """A chain of 60 tasks of three working days each, with a buffer after every tenth, and the delivery after it."""
    create_default_phases(workspace)
    phases = list(workspace.phases.order_by("sort_order"))
    days_off = get_days_off(workspace.id, FIRST)
    project = ProjectFactory(workspace=workspace, name="Container", identifier="CON", created_by=create_user)
    ProjectMember.objects.get_or_create(project=project, member=create_user, defaults={"role": 20})
    state = State.objects.create(project=project, name="Open", group="unstarted", color="#888", default=True)
    start, before = FIRST, None
    for number in range(TASKS):
        end = add_workdays(start, 2, days_off)
        issue = Issue.objects.create(
            project=project, name=f"Task {number:02}", state=state, start_date=start, target_date=end
        )
        IssueExtension.objects.create(
            issue=issue,
            phase=phases[number // 10],
            progress=50,
            execution="external" if number % 10 == 5 else "internal",
            supplier="Sample" if number % 10 == 5 else "",
        )
        if before:
            relation = IssueRelation.objects.create(
                project=project, issue=before, related_issue=issue, relation_type="finish_to_start"
            )
            if number % 10 == 0:
                RelationExtension.objects.create(relation=relation, buffer_days=2)
        before = issue
        start = add_workdays(end, 3 if (number + 1) % 10 == 0 else 1, days_off)
    delivery = ProjectMilestone.objects.create(
        workspace=workspace,
        project=project,
        name="Delivery",
        target_date=add_workdays(end, 6, days_off),
        original_target_date=end,
        owner=create_user,
    )
    MilestoneExtension.objects.create(milestone=delivery, kind="delivery", buffer_days=5)
    ProjectExtension.objects.create(project=project, kind="container", number_switchgear="P01-1", approval_note="x")
    return project


@pytest.fixture
def template(source, create_user):
    return capture_project_template(source, create_user, "Container")


@pytest.fixture
def create(session_client, workspace, template):
    def post(**data):
        body = {"name": "New", "identifier": "NEW", "template_id": str(template.id), **data}
        return session_client.post(f"/api/workspaces/{workspace.slug}/projects/", body, format="json")

    return post


def created(response):
    assert response.status_code == 201, response.json()
    return Project.objects.get(pk=response.json()["id"])


def check_plan(project):
    issues = list(Issue.objects.filter(project=project).order_by("sequence_id"))
    days_off = get_days_off(project.workspace_id, issues[0].start_date)
    assert len(issues) == TASKS
    for issue in issues:
        assert is_workday(issue.start_date, days_off) and is_workday(issue.target_date, days_off)
        assert count_workdays(issue.start_date, issue.target_date, days_off) == 3
    relations = IssueRelation.objects.filter(project=project).select_related("issue", "related_issue", "extension")
    assert len(relations) == TASKS - 1
    for relation in relations:
        buffer = relation.extension.buffer_days if hasattr(relation, "extension") else 0
        source, target = relation.issue, relation.related_issue
        assert not has_date_conflict(
            "finish_to_start",
            with_buffer(Span(source.start_date, source.target_date), buffer, days_off),
            Span(target.start_date, target.target_date),
        )
    assert RelationExtension.objects.filter(relation__project=project, buffer_days=2).count() == 5
    return issues


class TestBothDirections:
    def test_forwards_from_the_start(self, create):
        # A Saturday, so it starts on Monday. Christmas and New Year are in between.
        issues = check_plan(created(create(template_start_date="2026-11-07")))
        assert issues[0].start_date == date(2026, 11, 9)

    @pytest.mark.parametrize("delivery", [date(2027, 9, 15), date(2027, 9, 18)])
    def test_backwards_from_the_delivery(self, create, delivery):
        project = created(create(template_delivery_date=str(delivery)))
        issues = check_plan(project)
        milestone = ProjectMilestone.objects.get(project=project)
        assert (milestone.target_date, milestone.original_target_date) == (delivery, delivery)
        days_off = get_days_off(project.workspace_id, delivery)
        workday = delivery if is_workday(delivery, days_off) else delivery - timedelta(days=1)
        assert add_workdays(issues[-1].target_date, 6, days_off) == workday

    def test_without_a_delivery_the_last_day_counts(self, source, create, template):
        template.snapshot["milestones"] = []
        ProjectTemplate.objects.filter(pk=template.pk).update(snapshot=template.snapshot)
        issues = check_plan(created(create(template_delivery_date="2027-09-15")))
        assert issues[-1].target_date == date(2027, 9, 15)


class TestWhatIsTakenOver:
    def test_plan_but_not_the_project(self, source, create):
        project = created(create(template_start_date="2026-11-09"))
        extensions = IssueExtension.objects.filter(issue__project=project)
        assert extensions.filter(execution="external").count() == 6
        assert set(extensions.values_list("progress", "supplier").distinct()) == {(0, "")}
        assert extensions.values("phase").distinct().count() == 6
        details = ProjectExtension.objects.get(project=project)
        assert (details.kind, details.number_switchgear, details.approval_note) == ("container", "", "")
        milestone = MilestoneExtension.objects.get(milestone__project=project)
        assert (milestone.kind, milestone.buffer_days) == ("delivery", 5)

    def test_what_is_blocked_starts_as_usual(self, source, create_user, session_client, workspace):
        first, second = Issue.objects.filter(project=source).order_by("sequence_id")[:2]
        blocked = State.objects.filter(project=source, is_blocked=True).first() or State.objects.create(
            project=source, name="Blocked", group="started", color="#f00", is_blocked=True
        )
        IssueRelation.objects.create(project=source, issue=first, related_issue=second, relation_type="blocked_by")
        Issue.objects.filter(pk=first.pk).update(state=blocked)
        template = capture_project_template(source, create_user, "Blocked")
        body = {
            "name": "New",
            "identifier": "NEW",
            "template_id": str(template.id),
            "template_start_date": "2026-11-09",
        }
        project = created(session_client.post(f"/api/workspaces/{workspace.slug}/projects/", body, format="json"))
        check_plan(project)
        assert not Issue.objects.filter(project=project, state__is_blocked=True).exists()

    def test_templates_from_before(self, create, template):
        for key in ("external", "kind"):
            del template.snapshot[key]
        for relation in template.snapshot["relations"]:
            del relation["buffer_days"]
        for milestone in template.snapshot["milestones"]:
            del milestone["buffer_days"]
        ProjectTemplate.objects.filter(pk=template.pk).update(snapshot=template.snapshot, schema_version=1)
        project = created(create(template_start_date="2026-11-09"))
        assert Issue.objects.filter(project=project).count() == TASKS
        assert not RelationExtension.objects.filter(relation__project=project).exists()
        ProjectTemplate.objects.filter(pk=template.pk).update(schema_version=99)
        assert create(name="Other", identifier="OTH", template_start_date="2026-11-09").status_code == 400

    def test_the_source_stays_as_it_is(self, source, create):
        before = list(Issue.objects.filter(project=source).order_by("id").values())
        created(create(template_start_date="2026-11-09"))
        assert list(Issue.objects.filter(project=source).order_by("id").values()) == before


class TestPreview:
    @pytest.fixture
    def preview(self, session_client, workspace, template):
        url = f"/api/workspaces/{workspace.slug}/project-templates/{template.id}/preview/"
        return lambda **params: session_client.get(url, params)

    def test_dates_are_those_of_the_project(self, preview, create):
        shown = preview(template_delivery_date="2030-09-13").json()
        issues = check_plan(created(create(template_delivery_date="2030-09-13")))
        assert (shown["start_date"], shown["end_date"]) == (str(issues[0].start_date), "2030-09-13")
        assert shown["milestones"] == [{"name": "Delivery", "kind": "delivery", "date": "2030-09-13"}]
        assert [phase["start_date"] for phase in shown["phases"]] == [
            str(issues[n].start_date) for n in range(0, 60, 10)
        ]
        assert (shown["is_in_past"], shown["broken_dependencies"], shown["resource_conflicts"]) == (False, 0, [])

    def test_says_when_it_should_have_begun_already(self, preview):
        assert preview(template_delivery_date="2020-09-15").json()["is_in_past"] is True

    def test_one_date_is_needed(self, preview):
        assert preview().status_code == 400
        assert preview(template_start_date="2030-01-01", template_delivery_date="2030-12-01").status_code == 400
        assert preview(template_start_date="x").status_code == 400

    def test_booked_resources(self, session_client, workspace, source, create_user, preview, create, template):
        booth = WorkspaceResource.objects.create(workspace=workspace, name="Paint booth")
        used, other = Issue.objects.filter(project=source).order_by("sequence_id")[:2]
        template.snapshot["requirements"] = [
            {"issue_id": str(used.id), "resource_id": str(booth.id), "allocation_percent": 60}
        ]
        ProjectTemplate.objects.filter(pk=template.pk).update(snapshot=template.snapshot)
        assert preview(template_start_date="2030-03-04").json()["resource_conflicts"] == []
        Issue.objects.filter(pk=other.pk).update(start_date=date(2030, 3, 5), target_date=date(2030, 3, 20))
        IssueResourceRequirement.objects.create(issue=other, resource=booth, allocation_percent=50, project=source)
        assert preview(template_start_date="2030-03-04").json()["resource_conflicts"] == [
            {"resource": "Paint booth", "start_date": "2030-03-05", "end_date": "2030-03-06"}
        ]
        assert create(template_start_date="2030-03-04").status_code >= 400
        assert not Project.objects.filter(identifier="NEW").exists()
        project = created(create(template_start_date="2030-03-04", template_copy_resources=False))
        assert not IssueResourceRequirement.objects.filter(project=project).exists()
