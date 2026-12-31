# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Whether milestones can still be met, judged by the work items that belong to them."""

from collections import defaultdict

from django.db.models import Q

from plane.app.views.project.milestone import milestone_data, milestone_queryset
from plane.db.models import IssueRelation, ProjectMilestone
from plane.utils.portfolio import visible_issues
from plane.utils.scheduling import Span, has_date_conflict

CLOSED = ("completed", "cancelled")
# A page only shows the first reasons, the number of all is added
MAX_REASONS = 3


def _with_children(ids, issues):
    """The work items of a milestone and everything below them."""
    children = defaultdict(list)
    for issue in issues.values():
        children[issue["parent_id"]].append(issue["id"])
    found, waiting = set(), list(ids)
    while waiting:
        current = waiting.pop()
        if current not in found and current in issues:
            found.add(current)
            waiting.extend(children[current])
    return found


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
    belongs = {item.id: _with_children(linked[item.id] or [], issues) for item in milestones}
    is_open = {issue_id for issue_id, issue in issues.items() if issue["state__group"] not in CLOSED}
    waits_for = _broken_dependencies(set().union(*belongs.values()) & is_open, issues, is_open)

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


def _broken_dependencies(targets, issues, is_open):
    """What each of the work items waits for although the dates do not allow it."""
    found = defaultdict(list)
    relations = IssueRelation.objects.filter(
        Q(issue_id__in=targets) | Q(related_issue_id__in=targets),
        relation_type__in=("blocked_by", "finish_to_start", "start_before", "finish_before"),
    ).values_list("relation_type", "issue_id", "related_issue_id")
    for relation_type, source_id, target_id in relations:
        if relation_type == "blocked_by":
            source_id, target_id = target_id, source_id
        # What the user cannot see, for example in another project, is not mentioned
        if target_id not in targets or source_id not in is_open or source_id == target_id:
            continue
        source, target = issues[source_id], issues[target_id]
        if has_date_conflict(
            relation_type,
            Span(source["start_date"], source["target_date"]),
            Span(target["start_date"], target["target_date"]),
        ):
            found[target_id].append(source)
    return found
