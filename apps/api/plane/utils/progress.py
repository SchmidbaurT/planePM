# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Progress of work items in percent, see schmidbaur/migrations/0001_issue_progress.py for the rules."""

from decimal import Decimal

from django.db.models import DecimalField, Exists, ExpressionWrapper, F, Func, IntegerField, OuterRef, Q, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import serializers

from plane.db.models import Issue, State

PROGRESS_STEP = 5

# Work items that count towards the progress of what they belong to
COUNTED = Q(is_draft=False) & (Q(state__isnull=True) | ~Q(state__group__in=("cancelled", "triage")))


def counted_sub_issues(parent):
    """The sub-work items whose progress makes up the progress of their parent."""
    return Issue.objects.filter(COUNTED, parent_id=parent)


def progress_percent():
    return Func(F("pk"), function="schmidbaur_issue_progress_percent", output_field=IntegerField())


def with_own_fields(queryset):
    """Adds our own values to work items without a query per row.

    That is the shown progress, whether it comes from the sub-work items, the phase, and who does the work.
    """
    return queryset.annotate(
        progress=progress_percent(),
        is_progress_calculated=Exists(counted_sub_issues(OuterRef("pk"))),
        phase_id=F("extension__phase_id"),
        phase_order=F("extension__phase__sort_order"),
        # Work items without a row of our own are internal
        execution=Coalesce(F("extension__execution"), Value("internal")),
        supplier=Coalesce(F("extension__supplier"), Value("")),
        returns_on=F("extension__returns_on"),
    )


def is_progress_calculated(issue):
    # A work item that has not been saved yet has no parts, and no progress below
    return not issue._state.adding and counted_sub_issues(issue.pk).exists()


def read_progress(issue):
    if issue._state.adding:
        return 0
    return Issue.all_objects.filter(pk=issue.pk).values_list(progress_percent(), flat=True).first() or 0


class ProgressField(serializers.IntegerField):
    """Reads the value of with_own_fields() and only asks the database if the work item came without it."""

    def __init__(self, **kwargs):
        if not kwargs.get("read_only"):
            kwargs = {"required": False, "min_value": 0, "max_value": 100, **kwargs}
        super().__init__(**kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if value % PROGRESS_STEP and value != self._current():
            raise serializers.ValidationError(f"Progress is entered in steps of {PROGRESS_STEP}.")
        return value

    def _current(self):
        issue = getattr(self.parent, "instance", None)
        return read_progress(issue) if isinstance(issue, Issue) else None

    def get_attribute(self, instance):
        if isinstance(instance, dict):
            return instance.get("progress", 0)
        value = instance.__dict__.get("progress")
        return read_progress(instance) if value is None else value


def save_progress(issue, value, shown_before):
    """Stores an entered value.

    Returns the state the work item moved to because work on it has begun, or None.
    ``shown_before`` is the progress before this change: a form that sends it back unchanged changes nothing.
    """
    from plane.schmidbaur.models import IssueExtension

    if value == shown_before:
        return None
    group = issue.state.group if issue.state else None
    if group == "completed":
        if value == 100:
            return None
        raise serializers.ValidationError({"code": "PROGRESS_COMPLETED"})
    if is_progress_calculated(issue):
        raise serializers.ValidationError({"code": "PROGRESS_CALCULATED"})
    IssueExtension.objects.update_or_create(issue_id=issue.pk, defaults={"progress": value})
    if not value or group not in ("backlog", "unstarted"):
        return None
    started = (
        State.objects.filter(project_id=issue.project_id, group="started", is_blocked=False)
        .order_by("sequence", "id")
        .first()
    )
    if started is None:
        return None
    issue.state = started
    issue.save(update_fields=["state", "completed_at", "updated_at"])
    return started


def project_progress(issues):
    """Progress and weight per project over the top level of ``issues``, by the rule for the parts of a parent.

    ``issues`` are all work items a person may see, archived ones included: archiving a finished work item must
    not set the project back.
    """
    weight = Func(F("start_date"), F("target_date"), function="schmidbaur_progress_weight", output_field=IntegerField())
    value = Func(F("pk"), function="schmidbaur_issue_progress", output_field=DecimalField())
    rows = (
        issues.filter(Q(parent__isnull=True) | ~Q(parent_id__in=issues.order_by().values("id")))
        # What is decided in a meeting is not part of the plan, and a new decision does not set the project back
        .filter(COUNTED, meeting_decision__isnull=True)
        .order_by()
        .values("project_id")
        .annotate(
            weight=Sum(weight),
            value=Sum(ExpressionWrapper(weight * value, output_field=DecimalField())) / Sum(weight),
        )
    )
    return {row["project_id"]: (row["value"], row["weight"]) for row in rows}


def phase_progress(issues):
    """The same per project and phase, over what is at the top level of its phase. Keys are (project, phase)."""
    weight = Func(F("start_date"), F("target_date"), function="schmidbaur_progress_weight", output_field=IntegerField())
    value = Func(F("pk"), function="schmidbaur_issue_progress", output_field=DecimalField())
    rows = (
        issues.filter(extension__phase__isnull=False)
        .filter(Q(parent__isnull=True) | ~Q(parent__extension__phase=F("extension__phase")))
        .filter(COUNTED)
        .order_by()
        .values("project_id", "extension__phase_id")
        .annotate(
            weight=Sum(weight),
            value=Sum(ExpressionWrapper(weight * value, output_field=DecimalField())) / Sum(weight),
        )
    )
    return {(row["project_id"], row["extension__phase_id"]): (row["value"], row["weight"]) for row in rows}


def total_percent(parts):
    """The percentage shown for several (progress, weight) pairs, None if there are none."""
    weight = sum(weight for _, weight in parts)
    if not weight:
        return None
    value = sum(value * weight for value, weight in parts) / weight
    if value <= 0 or value >= 100:
        return 0 if value <= 0 else 100
    # As in schmidbaur_progress_percent: 0 and 100 only when it is exactly that
    return min(99, max(1, int(value + Decimal("0.5"))))
