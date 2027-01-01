# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What a project from a template would look like, before it is created."""

from collections import defaultdict
from datetime import date

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import IssueResourceRequirement, ResourceBlackout, Workspace, WorkspaceResource
from plane.schmidbaur.models import Phase
from plane.utils.project_templates import available_templates
from plane.utils.resource_booking import capacity_conflicts
from plane.utils.scheduling import Span, add_workdays, has_date_conflict, with_buffer
from plane.utils.template_plan import move_milestone, plan_template

MAX_CONFLICTS = 5


class TemplateDatesSerializer(serializers.Serializer):
    template_start_date = serializers.DateField(required=False, allow_null=True)
    template_delivery_date = serializers.DateField(required=False, allow_null=True)

    def validate(self, data):
        if bool(data.get("template_start_date")) == bool(data.get("template_delivery_date")):
            raise serializers.ValidationError({"template_start_date": "Either a start or a delivery date is required."})
        return data


def resource_conflicts(workspace, requirements, spans, days_off):
    """Where the new project would book more than there is, with what is booked already."""
    bookings = defaultdict(list)
    for item in requirements:
        start, end = spans[item["issue_id"]]
        if start and end:
            bookings[item["resource_id"]].append((start, end, item["allocation_percent"]))
    if not bookings:
        return []
    first = min(start for booked in bookings.values() for start, _, _ in booked)
    last = max(end for booked in bookings.values() for _, end, _ in booked)
    own = {key: list(value) for key, value in bookings.items()}
    for resource_id, start, end, percent in (
        IssueResourceRequirement.objects.filter(
            resource_id__in=own,
            issue__deleted_at__isnull=True,
            issue__archived_at__isnull=True,
            issue__is_draft=False,
            issue__project__archived_at__isnull=True,
            issue__project__deleted_at__isnull=True,
            issue__state__deleted_at__isnull=True,
            issue__state__is_triage=False,
            issue__start_date__lte=last,
            issue__target_date__gte=first,
        )
        .exclude(issue__state__group__in=["completed", "cancelled"])
        .values_list("resource_id", "issue__start_date", "issue__target_date", "allocation_percent")
    ):
        bookings[str(resource_id)].append((start, end, percent))
    for blackout in ResourceBlackout.objects.filter(resource_id__in=own, start_date__lte=last, target_date__gte=first):
        bookings[str(blackout.resource_id)].append((blackout.start_date, blackout.target_date, 100))
    names = {
        str(pk): name for pk, name in WorkspaceResource.objects.filter(workspace=workspace).values_list("id", "name")
    }
    conflicts = [
        {
            "resource": names[resource_id],
            "start_date": max(start, segment["start_date"]),
            "end_date": min(end, segment["target_date"]),
        }
        for resource_id, booked in own.items()
        if resource_id in names
        for segment in capacity_conflicts(bookings[resource_id])
        # Only where the new project is part of it
        for start, end, _ in booked
        if start <= segment["target_date"] and end >= segment["start_date"]
    ]
    merged = []
    for item in sorted(conflicts, key=lambda item: (item["resource"], item["start_date"])):
        last = merged[-1] if merged else None
        # One line for what goes on day after day, weekends included
        if (
            last
            and last["resource"] == item["resource"]
            and item["start_date"] <= add_workdays(last["end_date"], 1, days_off)
        ):
            last["end_date"] = max(last["end_date"], item["end_date"])
        else:
            merged.append(item)
    return sorted(merged, key=lambda item: (item["start_date"], item["resource"]))


class TemplatePreviewEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def get(self, request, slug, template_id):
        workspace = get_object_or_404(Workspace, slug=slug)
        template = get_object_or_404(available_templates(workspace, request.user), pk=template_id)
        serializer = TemplateDatesSerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        delivery = serializer.validated_data.get("template_delivery_date")
        snapshot = template.snapshot
        plan = plan_template(template, serializer.validated_data.get("template_start_date"), delivery)
        if plan is None:
            return Response({"start_date": None})

        def day(value):
            return date.fromisoformat(value) if value else None

        spans = {
            item["id"]: plan.move_span(day(item["start_date"]), day(item["target_date"])) for item in snapshot["issues"]
        }
        phase_of = {item["issue_id"]: item["phase_id"] for item in snapshot.get("phases", [])}
        days = defaultdict(list)
        for issue_id, span in spans.items():
            days[phase_of.get(issue_id)] += [value for value in span if value]
        phases = [
            {"id": str(phase_id), "start_date": min(days[str(phase_id)]), "end_date": max(days[str(phase_id)])}
            for phase_id in Phase.objects.filter(workspace=workspace, is_active=True)
            .order_by("sort_order")
            .values_list("id", flat=True)
            if days[str(phase_id)]
        ]
        milestones = [
            {
                "name": item["name"],
                "kind": item.get("kind", "standard"),
                "date": move_milestone(plan, item, delivery, snapshot),
            }
            for item in snapshot.get("milestones", [])
        ]
        everything = [value for values in days.values() for value in values]
        dates = everything + [item["date"] for item in milestones]
        broken = sum(
            has_date_conflict(
                item["relation_type"],
                with_buffer(Span(*spans[item["issue_id"]]), item.get("buffer_days", 0), plan.new_days_off),
                Span(*spans[item["related_issue_id"]]),
            )
            for item in snapshot["relations"]
            if item["relation_type"] != "blocked_by"
        )
        conflicts = resource_conflicts(workspace, snapshot["requirements"], spans, plan.new_days_off)
        start = min(dates, default=plan.new_days[0])
        return Response(
            {
                "start_date": start,
                "end_date": max(dates, default=plan.new_days[0]),
                "is_in_past": start < timezone.localdate(),
                "phases": phases,
                "milestones": sorted(milestones, key=lambda item: item["date"]),
                "broken_dependencies": broken,
                "resource_conflicts": conflicts[:MAX_CONFLICTS],
                "resource_conflict_count": len(conflicts),
            }
        )
