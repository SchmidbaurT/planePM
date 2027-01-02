# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Changing several work items of a project at once."""

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Project
from plane.utils.bulk_change import BulkChangeRefused, BulkChangeSerializer, change_issues
from plane.utils.host import base_host


class BulkChangeEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def post(self, request, slug, project_id):
        serializer = BulkChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        project = get_object_or_404(Project.objects.select_related("workspace"), pk=project_id, workspace__slug=slug)
        try:
            result = change_issues(project, request, serializer.validated_data, base_host(request=request, is_app=True))
        except BulkChangeRefused as refused:
            issue = refused.issue
            return Response(
                {"code": refused.code, "issue_id": issue and issue.id, "name": issue and issue.name},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(result, status=status.HTTP_200_OK)
