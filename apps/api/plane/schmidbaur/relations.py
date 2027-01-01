# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import IssueRelation, ProjectMember, Workspace
from plane.schmidbaur.models import RelationExtension
from plane.utils.portfolio import visible_issues
from plane.utils.scheduling import PLANNING_RELATIONS


class BufferSerializer(serializers.Serializer):
    buffer_days = serializers.IntegerField(min_value=0, max_value=250)


class RelationBufferEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def patch(self, request, slug, relation_id):
        """Only the buffer is saved. What it means for the dates is asked for like any other change of dates."""
        workspace = get_object_or_404(Workspace, slug=slug)
        visible = visible_issues(workspace, request.user)
        relation = get_object_or_404(
            IssueRelation.objects.filter(issue__in=visible, related_issue__in=visible).select_related(
                "issue", "related_issue"
            ),
            pk=relation_id,
        )
        projects = (relation.issue.project_id, relation.related_issue.project_id)
        if not ProjectMember.objects.filter(
            project_id__in=projects, member=request.user, is_active=True, role__gte=ROLE.MEMBER.value
        ).exists():
            raise PermissionDenied()
        serializer = BufferSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        days = serializer.validated_data["buffer_days"]
        # "Blocked by" says that something is in the way right now, there is nothing to wait for afterwards
        if relation.relation_type not in PLANNING_RELATIONS:
            raise serializers.ValidationError({"code": "NOT_PLANNED"})
        if days:
            RelationExtension.objects.update_or_create(relation=relation, defaults={"buffer_days": days})
        else:
            RelationExtension.objects.filter(relation=relation).delete()
        return Response({"id": str(relation.id), "buffer_days": days})
