# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Module imports
from ..base import BaseAPIView
from plane.db.models.workspace import WorkspaceUserPreference
from plane.app.serializers.workspace import WorkspaceUserPreferenceSerializer
from plane.app.permissions import allow_permission, ROLE
from plane.db.models import Workspace


# Third party imports
from rest_framework.response import Response
from rest_framework import status


# Plane pins drafts and stickies for everybody and numbers new rows 65535, 75535, ... Ours start one higher, so
# rows that still have Plane's numbers were never arranged by anyone.
PLANE_SORT_ORDER = 65535
SORT_ORDER = PLANE_SORT_ORDER + 1
SORT_ORDER_STEP = 10000


def unpin_untouched_items(user, workspace_id):
    """Move drafts and stickies to "More" once, for people who have not arranged their sidebar themselves."""
    keys = WorkspaceUserPreference.UserPreferenceKeys
    rows = list(
        WorkspaceUserPreference.objects.filter(
            user=user, workspace_id=workspace_id, key__in=[keys.DRAFTS, keys.STICKIES, keys.YOUR_WORK]
        )
    )
    is_untouched = all(row.is_pinned and (row.sort_order - PLANE_SORT_ORDER) % SORT_ORDER_STEP == 0 for row in rows)
    if not rows or not is_untouched:
        return
    for row in rows:
        row.is_pinned = row.key == keys.YOUR_WORK
        row.sort_order += 1
    WorkspaceUserPreference.objects.bulk_update(rows, ["is_pinned", "sort_order"])


class WorkspaceUserPreferenceViewSet(BaseAPIView):
    model = WorkspaceUserPreference
    use_read_replica = True

    def get_serializer_class(self):
        return WorkspaceUserPreferenceSerializer

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        workspace = Workspace.objects.get(slug=slug)

        unpin_untouched_items(request.user, workspace.id)

        get_preference = WorkspaceUserPreference.objects.filter(user=request.user, workspace_id=workspace.id)

        create_preference_keys = []

        keys = [key for key, _ in WorkspaceUserPreference.UserPreferenceKeys.choices]

        for preference in keys:
            if preference not in get_preference.values_list("key", flat=True):
                create_preference_keys.append(preference)

                preference = WorkspaceUserPreference.objects.bulk_create(
                    [
                        WorkspaceUserPreference(
                            key=key,
                            user=request.user,
                            workspace=workspace,
                            sort_order=(SORT_ORDER + (i * SORT_ORDER_STEP)),
                            is_pinned=key == WorkspaceUserPreference.UserPreferenceKeys.YOUR_WORK,
                        )
                        for i, key in enumerate(create_preference_keys)
                    ],
                    batch_size=10,
                    ignore_conflicts=True,
                )

        preferences = (
            WorkspaceUserPreference.objects.filter(user=request.user, workspace_id=workspace.id)
            .order_by("sort_order")
            .values("key", "is_pinned", "sort_order")
        )

        user_preferences = {}

        for preference in preferences:
            user_preferences[(str(preference["key"]))] = {
                "is_pinned": preference["is_pinned"],
                "sort_order": preference["sort_order"],
            }
        return Response(
            user_preferences,
            status=status.HTTP_200_OK,
        )

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def patch(self, request, slug):
        for data in request.data:
            key = data.pop("key", None)
            if not key:
                continue

            preference = WorkspaceUserPreference.objects.filter(
                key=key, workspace__slug=slug, user=request.user
            ).first()

            if not preference:
                continue

            if "is_pinned" in data:
                preference.is_pinned = data["is_pinned"]

            if "sort_order" in data:
                preference.sort_order = data["sort_order"]

            preference.save(update_fields=["is_pinned", "sort_order"])

        return Response({"message": "Successfully updated"}, status=status.HTTP_200_OK)
