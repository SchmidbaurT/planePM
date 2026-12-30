# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework import status

from plane.db.models import User, WorkspaceMember
from plane.db.models.workspace import WorkspaceUserPreference


@pytest.mark.contract
class TestWorkspaceUserPreferencePatch:
    """Contract tests for the sidebar preference PATCH endpoint.

    Regression coverage for #9260: ``patch`` filtered ``WorkspaceUserPreference``
    by ``key``/``workspace__slug`` only, so in a workspace with multiple members
    ``.first()`` (ordered by ``-created_at``) could return — and mutate — another
    member's preference row instead of the requesting user's.
    """

    KEY = WorkspaceUserPreference.UserPreferenceKeys.ANALYTICS.value

    @pytest.mark.django_db
    def test_patch_only_updates_requesting_users_preference(self, session_client, create_user, workspace):
        """A member's PATCH must update only their own preference, never another member's."""
        # A second, more-recently-active member of the same workspace.
        other_user = User.objects.create(
            email="other@plane.so", username="other_user", first_name="Other", last_name="User"
        )
        WorkspaceMember.objects.create(workspace=workspace, member=other_user, role=15)

        own_pref = WorkspaceUserPreference.objects.create(
            workspace=workspace, user=create_user, key=self.KEY, is_pinned=False, sort_order=100
        )
        other_pref = WorkspaceUserPreference.objects.create(
            workspace=workspace, user=other_user, key=self.KEY, is_pinned=False, sort_order=200
        )

        # Force the other member's row to sort first under the model's ``-created_at``
        # ordering, so an unscoped ``.first()`` would deterministically pick it.
        now = timezone.now()
        WorkspaceUserPreference.objects.filter(pk=own_pref.pk).update(created_at=now)
        WorkspaceUserPreference.objects.filter(pk=other_pref.pk).update(created_at=now + timedelta(minutes=1))

        url = reverse("workspace-user-preference", kwargs={"slug": workspace.slug})
        response = session_client.patch(url, [{"key": self.KEY, "is_pinned": True, "sort_order": 999}], format="json")

        assert response.status_code == status.HTTP_200_OK

        own_pref.refresh_from_db()
        other_pref.refresh_from_db()

        # The requesting user's preference is updated...
        assert own_pref.is_pinned is True
        assert own_pref.sort_order == 999
        # ...and the other member's preference is left untouched.
        assert other_pref.is_pinned is False
        assert other_pref.sort_order == 200

    @pytest.mark.django_db
    def test_patch_updates_own_preference(self, session_client, create_user, workspace):
        """Baseline: a member's PATCH persists changes to their own preference row."""
        preference = WorkspaceUserPreference.objects.create(
            workspace=workspace, user=create_user, key=self.KEY, is_pinned=False, sort_order=100
        )

        url = reverse("workspace-user-preference", kwargs={"slug": workspace.slug})
        response = session_client.patch(url, [{"key": self.KEY, "is_pinned": True, "sort_order": 42}], format="json")

        assert response.status_code == status.HTTP_200_OK

        preference.refresh_from_db()
        assert preference.is_pinned is True
        assert preference.sort_order == 42


@pytest.mark.contract
class TestWorkspaceUserPreferenceDefaults:
    """The sidebar starts tidy: drafts and stickies are listed under "More" until somebody pins them."""

    KEYS = WorkspaceUserPreference.UserPreferenceKeys

    def load(self, client, workspace):
        response = client.get(reverse("workspace-user-preference", kwargs={"slug": workspace.slug}))
        assert response.status_code == status.HTTP_200_OK
        return {key for key, value in response.data.items() if value["is_pinned"]}

    def create(self, user, workspace, **sort_orders):
        for key, (is_pinned, sort_order) in sort_orders.items():
            WorkspaceUserPreference.objects.create(
                workspace=workspace, user=user, key=key, is_pinned=is_pinned, sort_order=sort_order
            )

    @pytest.mark.django_db
    def test_new_people_start_with_their_work_only(self, session_client, workspace):
        assert self.load(session_client, workspace) == {"your_work"}

    @pytest.mark.django_db
    def test_untouched_sidebar_is_tidied_once(self, session_client, create_user, workspace):
        self.create(create_user, workspace, drafts=(True, 95535), your_work=(True, 105535), stickies=(True, 125535))
        assert self.load(session_client, workspace) == {"your_work"}

        # Whoever pins an item afterwards keeps it.
        url = reverse("workspace-user-preference", kwargs={"slug": workspace.slug})
        for key in ("drafts", "stickies"):
            session_client.patch(url, [{"key": key, "is_pinned": True}], format="json")
        assert self.load(session_client, workspace) == {"your_work", "drafts", "stickies"}

    @pytest.mark.django_db
    @pytest.mark.parametrize(
        "rows, expected",
        [
            # one item unpinned by hand
            (
                {"drafts": (True, 95535), "your_work": (True, 105535), "stickies": (False, 125535)},
                {"drafts", "your_work"},
            ),
            # order changed by hand
            ({"drafts": (True, 0), "your_work": (True, 1), "stickies": (True, 2)}, {"drafts", "your_work", "stickies"}),
        ],
    )
    def test_personal_choice_is_kept(self, session_client, create_user, workspace, rows, expected):
        self.create(create_user, workspace, **rows)
        assert self.load(session_client, workspace) == expected
