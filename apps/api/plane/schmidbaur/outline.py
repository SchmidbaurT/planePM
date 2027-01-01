# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.shortcuts import get_object_or_404
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Workspace
from plane.utils.outline_numbers import outline_numbers
from plane.utils.portfolio import visible_issues


class OutlineNumbersEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id):
        """The numbers of the work items someone may see. Those of others are counted, but not listed."""
        workspace = get_object_or_404(Workspace, slug=slug)
        visible = set(
            visible_issues(workspace, request.user).filter(project_id=project_id).values_list("id", flat=True)
        )
        return Response(
            {str(issue_id): number for issue_id, number in outline_numbers([project_id]).items() if issue_id in visible}
        )
