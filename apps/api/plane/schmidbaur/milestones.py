# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Whether milestones can still be met, judged by the work items that belong to them."""

from collections import defaultdict

from django.db.models import Q
from django.db.models.functions import Coalesce
from django.utils import timezone

from plane.app.views.project.milestone import milestone_data, milestone_queryset
from plane.db.models import Issue, IssueRelation, ProjectMilestone
from plane.utils.portfolio import visible_issues
from plane.utils.scheduling import (
    Span,
    get_used_buffer,
    has_date_conflict,
    subtract_workdays,
    with_buffer,
    with_children,
)
from plane.utils.work_calendar import get_days_off

CLOSED = ("completed", "cancelled")
# A page only shows the first reasons, the number of all is added
MAX_REASONS = 3


def _describe(issue):
    return {
        "id": str(issue["id"]),
        "name": issue["name"],
        "identifier": f"{issue['project__identifier']}-{issue['sequence_id']}",
        "project_id": str(issue["project_id"]),
        "target_date": issue["target_date"],
    }


def milestone_rows(workspace, user, project_ids=None):
    """All milestones the user can see, in order of their dates, each with its state and the reasons for a risk.

    state is reached, overdue, at_risk or open. A milestone is at risk when an open work item that belongs to it ends
    later than the milestone, or starts before the work item it waits for is done.
    """
    milestones = (
        milestone_queryset(workspace, user)
        .select_related("project", "owner", "extension")
        .prefetch_related("issues")
        .order_by("target_date", "created_at")
    )
    if project_ids is not None:
        milestones = milestones.filter(project_id__in=project_ids)
    milestones = list(milestones)
    linked = dict.fromkeys(item.id for item in milestones)
    for milestone_id, issue_id in ProjectMilestone.issues.through.objects.filter(
        projectmilestone_id__in=linked
    ).values_list("projectmilestone_id", "issue_id"):
        linked[milestone_id] = [*(linked[milestone_id] or []), issue_id]

    projects = {item.project_id for item in milestones if linked[item.id]}
    fields = ("id", "name", "project_id", "parent_id", "sequence_id", "start_date", "target_date")
    issues = {
        issue["id"]: issue
        for issue in visible_issues(workspace, user)
        .filter(project_id__in=projects)
        .values(*fields, "project__identifier", "state__group")
    }
    parent_of = {issue_id: issue["parent_id"] for issue_id, issue in issues.items()}
    belongs = {item.id: with_children(linked[item.id] or [], parent_of) for item in milestones}
    days_off = get_days_off(workspace.id, timezone.localdate())
    is_open = {issue_id for issue_id, issue in issues.items() if issue["state__group"] not in CLOSED}
    waits_for = broken_dependencies(set().union(*belongs.values()) & is_open, issues, is_open, days_off)

    rows = []
    for milestone in milestones:
        row = milestone_data(milestone)
        own = [issue_id for issue_id in linked[milestone.id] or [] if issue_id in issues]
        row["issues"] = [
            {**_describe(issues[issue_id]), "is_done": issue_id not in is_open}
            for issue_id in sorted(own, key=lambda value: issues[value]["sequence_id"])
        ]
        row["issue_ids"] = [item["id"] for item in row["issues"]]
        last_day = row["end_date"] or row["target_date"]
        row["buffer"] = describe_buffer(
            milestone, [issues[i]["target_date"] for i in belongs[milestone.id] & is_open], days_off
        )
        reasons = []
        if row["status"] != "reached":
            still_open = sorted(belongs[milestone.id] & is_open, key=lambda value: issues[value]["sequence_id"])
            late = [issues[i] for i in still_open if issues[i]["target_date"] and issues[i]["target_date"] > last_day]
            # A parent ends with its last child, the child says more
            parents = {issue["parent_id"] for issue in late}
            late = sorted(
                (issue for issue in late if issue["id"] not in parents),
                key=lambda issue: issue["target_date"],
                reverse=True,
            )
            reasons = [
                {"kind": "late", "issue": _describe(issue), "days": (issue["target_date"] - last_day).days}
                for issue in late
            ] + [
                {"kind": "dependency", "issue": _describe(issues[i]), "waits_for": _describe(source)}
                for i in still_open
                for source in waits_for[i]
            ]
        row["reasons"] = reasons[:MAX_REASONS]
        row["reason_count"] = len(reasons)
        row["state"] = "at_risk" if row["status"] == "open" and reasons else row["status"]
        rows.append(row)
    return rows


def describe_buffer(milestone, ends, days_off):
    """The days kept free before a delivery, and how many of them the open work items that belong to it take."""
    extension = getattr(milestone, "extension", None)
    if not extension or not extension.buffer_days or milestone.completed_at:
        return None
    due, days = milestone.target_date, extension.buffer_days
    last = max((day for day in ends if day), default=None)
    return {
        "days": days,
        "start_date": subtract_workdays(due, days, days_off),
        # Without linked work items nobody can know
        "used": None if last is None and not milestone.issues.all() else get_used_buffer(due, days, last, days_off),
    }


def buffers_of_project(project, milestones):
    """The buffer of each milestone of one project, for pages that do not need their state."""
    if not any(getattr(item, "extension", None) and item.extension.buffer_days for item in milestones):
        return {}
    issues = {
        issue["id"]: issue
        for issue in Issue.issue_objects.filter(project=project).values(
            "id", "parent_id", "target_date", "state__group"
        )
    }
    parents = {issue_id: issue["parent_id"] for issue_id, issue in issues.items()}
    days_off = get_days_off(project.workspace_id, timezone.localdate())
    return {
        str(item.id): describe_buffer(
            item,
            [
                issues[issue_id]["target_date"]
                for issue_id in with_children([issue.id for issue in item.issues.all()], parents)
                if issues[issue_id]["state__group"] not in CLOSED
            ],
            days_off,
        )
        for item in milestones
    }


def broken_dependencies(targets, issues, is_open, days_off):
    """What each of the work items waits for although the dates do not allow it."""
    found = defaultdict(list)
    relations = IssueRelation.objects.filter(
        Q(issue_id__in=targets) | Q(related_issue_id__in=targets),
        relation_type__in=("blocked_by", "finish_to_start", "start_before", "finish_before"),
    ).values_list("relation_type", "issue_id", "related_issue_id", Coalesce("extension__buffer_days", 0))
    for relation_type, source_id, target_id, buffer in relations:
        if relation_type == "blocked_by":
            source_id, target_id = target_id, source_id
        # What the user cannot see, for example in another project, is not mentioned
        if target_id not in targets or source_id not in is_open or source_id == target_id:
            continue
        source, target = issues[source_id], issues[target_id]
        if has_date_conflict(
            relation_type,
            with_buffer(Span(source["start_date"], source["target_date"]), buffer, days_off),
            Span(target["start_date"], target["target_date"]),
        ):
            found[target_id].append(source)
    return found
