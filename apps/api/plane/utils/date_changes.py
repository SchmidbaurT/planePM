# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Saving new dates together with what follows from them, all of it or nothing."""

import json
from functools import partial
from zoneinfo import ZoneInfo

from django.core.serializers.json import DjangoJSONEncoder
from django.db import DatabaseError, transaction
from django.db.models import Q
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import serializers

from plane.bgtasks.issue_activities_task import issue_activity
from plane.bgtasks.webhook_task import model_activity
from plane.db.models import Issue, IssueRelation
from plane.schmidbaur.models import MilestoneExtension, ProjectExtension
from plane.utils.portfolio import visible_issues
from plane.utils.resource_booking import lock_resource_workspace, resource_error_response, validate_resource_workspace
from plane.utils.scheduling import PLANNING_RELATIONS, Link, Span, Task, get_used_buffer, plan_changes, with_children
from plane.utils.work_calendar import get_days_off

CLOSED = ("completed", "cancelled")
DATES = ("start_date", "target_date")


class SpanSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    start_date = serializers.DateField(required=False, allow_null=True)
    target_date = serializers.DateField(required=False, allow_null=True)


class DateChangeSerializer(serializers.Serializer):
    updates = SpanSerializer(many=True, allow_empty=True, max_length=1000)
    # "ask": do what the project wants, "all": move what follows, "none": only save what was sent
    followers = serializers.ChoiceField(choices=["ask", "all", "none"], default="none")
    # What the person was shown before choosing "all"
    expected = SpanSerializer(many=True, required=False, max_length=5000)
    # Dates that must still be in place, so that undoing does not overwrite the change of someone else
    current = SpanSerializer(many=True, required=False, max_length=5000)

    def validate_updates(self, updates):
        ids = [update["id"] for update in updates]
        if len(set(ids)) != len(ids):
            raise serializers.ValidationError("Duplicate work item.")
        return updates


class ScheduleChanged(Exception):
    def __init__(self, preview=None):
        self.preview = preview


def _is_fixed(issue, today):
    """Work that has begun is not moved to a later date."""
    return bool(
        issue.state
        and issue.state.group == "started"
        and not issue.state.is_blocked
        and issue.start_date
        and issue.start_date <= today
    )


def _load(project, today):
    issues = {
        issue.id: issue
        for issue in Issue.issue_objects.filter(project=project)
        .select_related("state")
        .only("id", "name", "sequence_id", "parent_id", "project_id", "state", *DATES)
    }
    relations = list(
        IssueRelation.objects.filter(relation_type__in=PLANNING_RELATIONS)
        .filter(Q(issue__project=project) | Q(related_issue__project=project))
        .values_list("relation_type", "issue_id", "related_issue_id", Coalesce("extension__buffer_days", 0))
    )
    outside = {issue_id for _, *ends, _buffer in relations for issue_id in ends} - issues.keys()
    others = {
        issue.id: issue
        for issue in Issue.issue_objects.filter(id__in=outside)
        .exclude(project=project)
        .select_related("state", "project")
    }
    tasks = {
        issue.id: Task(
            id=issue.id,
            span=Span(issue.start_date, issue.target_date),
            parent_id=issue.parent_id,
            is_closed=bool(issue.state and issue.state.group in CLOSED),
            is_fixed=issue.id in others or _is_fixed(issue, today),
        )
        for issue in [*issues.values(), *others.values()]
    }
    return issues, others, tasks, [Link(*relation) for relation in relations]


def _row(issue, span):
    return {
        "id": str(issue.id),
        "name": issue.name,
        "sequence_id": issue.sequence_id,
        "old_start_date": issue.start_date,
        "old_target_date": issue.target_date,
        "start_date": span.start,
        "target_date": span.end,
    }


def _describe(project, user, issues, others, updates, plan, days_off):
    """The change in the words of the person who sees it, without names of hidden work items."""
    visible = set(visible_issues(project.workspace, user).filter(id__in=others).values_list("id", flat=True))
    everything = issues | others

    def name(issue_id):
        return everything[issue_id].name if issue_id in issues or issue_id in visible else None

    spans = updates | {issue_id: change.span for issue_id, change in plan.changes.items()}
    conflicts = []
    for link in plan.conflicts:
        source = spans.get(link.source_id) or _span(everything[link.source_id])
        target = spans.get(link.target_id) or _span(everything[link.target_id])
        kind = link.relation_type
        first = target.end if kind == "finish_before" else target.start
        last = source.start if kind == "start_before" else source.end
        conflicts.append(
            {
                "relation_type": kind,
                "source_id": str(link.source_id) if name(link.source_id) else None,
                "source_name": name(link.source_id),
                "target_id": str(link.target_id) if name(link.target_id) else None,
                "target_name": name(link.target_id),
                "days": (last - first).days,
                "buffer_days": link.buffer,
            }
        )
    deliveries, buffers = [], []
    parents = {issue.id: issue.parent_id for issue in issues.values()}
    ends = {
        issue.id: issue.target_date
        for issue in issues.values()
        if issue.target_date and not (issue.state and issue.state.group in CLOSED)
    }
    new_ends = ends | {issue_id: span.end for issue_id, span in spans.items() if issue_id in ends and span.end}
    for extension in (
        MilestoneExtension.objects.filter(
            milestone__project=project, milestone__deleted_at__isnull=True, milestone__completed_at__isnull=True
        )
        .filter(kind=MilestoneExtension.Kind.DELIVERY)
        .select_related("milestone")
        .prefetch_related("milestone__issues")
    ):
        due = extension.milestone.target_date
        late = [
            span.end
            for issue_id, span in spans.items()
            if span.end and span.end > due and not (issues[issue_id].target_date and issues[issue_id].target_date > due)
        ]
        if late:
            deliveries.append({"name": extension.milestone.name, "target_date": due, "days": (max(late) - due).days})
        if extension.buffer_days:
            linked = with_children([issue.id for issue in extension.milestone.issues.all()], parents)
            before, after = (
                get_used_buffer(
                    due, extension.buffer_days, max((day[i] for i in linked if i in day), default=None), days_off
                )
                for day in (ends, new_ends)
            )
            if after > before:
                buffers.append({"name": extension.milestone.name, "days": extension.buffer_days, "used": after})
    changes = [
        {**_row(issues[issue_id], change.span), "reason": change.reason, "because": name(change.because_id)}
        for issue_id, change in plan.changes.items()
    ]
    changes.sort(
        key=lambda row: (
            row["start_date"] or row["target_date"],
            row["target_date"] or row["start_date"],
            row["name"],
        )
    )
    return {
        "changes": changes,
        "conflicts": conflicts,
        "deliveries": deliveries,
        "buffers": buffers,
        "is_circular": plan.is_circular,
    }


def _span(issue):
    return Span(issue.start_date, issue.target_date)


def _try(workspace_id, issues, spans):
    """The answer of the database when a resource would be booked twice. Leaves nothing behind."""
    try:
        with transaction.atomic():
            for issue_id, span in spans.items():
                Issue.objects.filter(pk=issue_id).update(start_date=span.start, target_date=span.end)
            validate_resource_workspace(workspace_id)
            transaction.set_rollback(True)
    except DatabaseError as error:
        response = resource_error_response(error)
        if response is None:
            raise
        return dict(response.data)
    return None


def _save(project, user, issues, updates, plan, origin):
    spans = updates | {issue_id: change.span for issue_id, change in plan.changes.items()}
    rows = [_row(issues[issue_id], span) for issue_id, span in spans.items()]
    epoch = int(timezone.now().timestamp())
    saved = []
    for issue_id, span in spans.items():
        issue = issues[issue_id]
        old = {"start_date": issue.start_date, "target_date": issue.target_date}
        new = {"start_date": span.start, "target_date": span.end}
        changed = {key: value for key, value in new.items() if value != old[key]}
        if not changed:
            continue
        issue.start_date, issue.target_date = span.start, span.end
        issue.updated_at, issue.updated_by = timezone.now(), user
        saved.append(issue)
        requested = json.loads(json.dumps(changed, cls=DjangoJSONEncoder))
        current = json.dumps(old, cls=DjangoJSONEncoder)
        history = dict(requested)
        change = plan.changes.get(issue_id)
        if change:
            cause = issues[change.because_id]
            history["moved_by"] = {"id": str(cause.id), "name": cause.name}
        transaction.on_commit(
            partial(
                issue_activity.delay,
                type="issue.activity.updated",
                requested_data=json.dumps(history),
                current_instance=current,
                issue_id=str(issue_id),
                actor_id=str(user.id),
                project_id=str(project.id),
                epoch=epoch,
            )
        )
        transaction.on_commit(
            partial(
                model_activity.delay,
                model_name="issue",
                model_id=str(issue_id),
                requested_data=requested,
                current_instance=current,
                actor_id=user.id,
                slug=project.workspace.slug,
                origin=origin,
            )
        )
    Issue.objects.bulk_update(saved, [*DATES, "updated_at", "updated_by"])
    validate_resource_workspace(project.workspace_id)
    return rows


@transaction.atomic
def change_dates(project, user, data, origin=None):
    """Saves new dates, or says what would follow when the person has to decide first.

    Everything is worked out again under the lock, so that it also holds when two people plan at once.
    """
    lock_resource_workspace(project.workspace_id)
    ids = [update["id"] for update in data["updates"]]
    list(Issue.objects.select_for_update(of=("self",)).filter(project=project, id__in=ids).order_by("id"))
    today = timezone.localdate(timezone=ZoneInfo(project.timezone))
    issues, others, tasks, links = _load(project, today)
    days_off = get_days_off(project.workspace_id, today)
    if any(issue_id not in issues for issue_id in ids):
        raise serializers.ValidationError("Invalid work item.")
    for item in data.get("current", []):
        issue = issues.get(item["id"])
        if issue is None or any(item[key] != getattr(issue, key) for key in DATES if key in item):
            raise ScheduleChanged()
    updates = {}
    for item in data["updates"]:
        issue = issues[item["id"]]
        span = Span(*(item.get(key, getattr(issue, key)) for key in DATES))
        if span.start and span.end and span.start > span.end:
            raise serializers.ValidationError("Start date cannot exceed target date.")
        updates[issue.id] = span

    plan = plan_changes(tasks, links, updates, days_off)
    mode = (
        ProjectExtension.objects.filter(project=project).values_list("date_change", flat=True).first()
        or ProjectExtension.DateChange.ASK
    )
    choice = data["followers"]
    if choice == "ask" and mode == ProjectExtension.DateChange.WARN:
        choice = "none"

    if choice != "none" and plan.changes:
        everything = updates | {issue_id: change.span for issue_id, change in plan.changes.items()}
        shown = {item["id"]: (item.get("start_date"), item.get("target_date")) for item in data.get("expected", [])}
        planned = {issue_id: (change.span.start, change.span.end) for issue_id, change in plan.changes.items()}
        is_outdated = choice == "all" and shown != planned
        blocked = _try(project.workspace_id, issues, everything)
        if blocked or is_outdated or (choice == "ask" and mode == ProjectExtension.DateChange.ASK):
            preview = {
                "saved": False,
                **_describe(project, user, issues, others, updates, plan, days_off),
                "resource_conflict": blocked,
                # Moving only this one can book a resource twice as well, with a work item that stays behind
                "resource_conflict_alone": _try(project.workspace_id, issues, updates),
            }
            if is_outdated:
                raise ScheduleChanged(preview)
            return preview
    elif plan.changes:
        # Only these dates change, so what depends on them may no longer fit
        tasks_alone = {
            task_id: Task(task.id, task.span, task.parent_id, task.is_closed, True) for task_id, task in tasks.items()
        }
        plan = plan_changes(tasks_alone, links, updates, days_off)
        plan.changes = {}

    description = _describe(project, user, issues, others, updates, plan, days_off)
    rows = _save(project, user, issues, updates, plan, origin)
    return {"saved": True, **description, "items": rows}
