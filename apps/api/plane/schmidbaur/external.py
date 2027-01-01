# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Details of work that a supplier does."""

import json
from collections import defaultdict

from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.bgtasks.issue_activities_task import issue_activity
from plane.db.models import IssueRelation, Workspace
from plane.schmidbaur.models import IssueExtension
from plane.utils.portfolio import visible_issues
from plane.utils.scheduling import FINISH_TO_START, Span, has_date_conflict, with_buffer
from plane.utils.work_calendar import get_days_off

CLOSED = ("completed", "cancelled")
FIELDS = ("supplier", "order_number", "sent_on", "returns_on")


class ExternalWorkSerializer(serializers.Serializer):
    supplier = serializers.CharField(max_length=120, allow_blank=True, required=False)
    order_number = serializers.CharField(max_length=40, allow_blank=True, required=False)
    sent_on = serializers.DateField(allow_null=True, required=False)
    returns_on = serializers.DateField(allow_null=True, required=False)


def waiting_for_return(issue, returns_on, visible, today):
    """Work items that are planned to start before this one is back from the supplier."""
    if returns_on is None:
        return []
    days_off = get_days_off(issue.workspace_id, today)
    relations = (
        IssueRelation.objects.filter(issue=issue, relation_type=FINISH_TO_START, related_issue__in=visible)
        .exclude(related_issue__state__group__in=CLOSED)
        .select_related("related_issue", "extension")
        .order_by("related_issue__start_date")
    )
    return [
        {
            "id": str(relation.related_issue_id),
            "project_id": str(relation.related_issue.project_id),
            "name": relation.related_issue.name,
            "start_date": relation.related_issue.start_date,
        }
        for relation in relations
        if has_date_conflict(
            FINISH_TO_START,
            with_buffer(
                Span(None, returns_on), getattr(getattr(relation, "extension", None), "buffer_days", 0), days_off
            ),
            Span(relation.related_issue.start_date, relation.related_issue.target_date),
        )
    ]


class ExternalWorkEndpoint(BaseAPIView):
    def describe(self, issue, visible):
        extension = IssueExtension.objects.filter(pk=issue.pk).first() or IssueExtension(issue_id=issue.pk)
        return {
            **{field: getattr(extension, field) for field in FIELDS},
            "too_late_for": waiting_for_return(issue, extension.returns_on, visible, timezone.localdate()),
        }

    def get_issue(self, request, slug, project_id, issue_id):
        workspace = get_object_or_404(Workspace, slug=slug)
        visible = visible_issues(workspace, request.user)
        return get_object_or_404(visible.select_related("state"), project_id=project_id, pk=issue_id), visible

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id, issue_id):
        issue, visible = self.get_issue(request, slug, project_id, issue_id)
        return Response(self.describe(issue, visible))

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    @transaction.atomic
    def patch(self, request, slug, project_id, issue_id):
        issue, visible = self.get_issue(request, slug, project_id, issue_id)
        serializer = ExternalWorkSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        extension, _ = IssueExtension.objects.select_for_update().get_or_create(issue_id=issue.pk)
        before = {field: getattr(extension, field) for field in FIELDS}
        for field, value in serializer.validated_data.items():
            setattr(extension, field, value)
        if extension.sent_on and extension.returns_on and extension.returns_on < extension.sent_on:
            raise serializers.ValidationError({"code": "RETURNS_BEFORE_SENT"})
        changed = {field: getattr(extension, field) for field in FIELDS if getattr(extension, field) != before[field]}
        if changed:
            extension.save(update_fields=[*changed, "updated_at"])
            transaction.on_commit(
                lambda: issue_activity.delay(
                    type="issue.activity.updated",
                    requested_data=json.dumps(changed, cls=DjangoJSONEncoder),
                    current_instance=json.dumps(before, cls=DjangoJSONEncoder),
                    issue_id=str(issue.id),
                    actor_id=str(request.user.id),
                    project_id=str(project_id),
                    epoch=int(timezone.now().timestamp()),
                )
            )
        return Response(self.describe(issue, visible))


class SuppliersEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def get(self, request, slug):
        """The names that have been used before, the one used most often first."""
        workspace = get_object_or_404(Workspace, slug=slug)
        names = defaultdict(int)
        for name in (
            IssueExtension.objects.filter(issue__in=visible_issues(workspace, request.user))
            .exclude(supplier="")
            .values_list("supplier", flat=True)
        ):
            names[name] += 1
        return Response(sorted(names, key=lambda name: (-names[name], name.lower()))[:200])
