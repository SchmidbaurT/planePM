# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from uuid import uuid4

import pytest

from plane.db.models import WorkspaceHomePreference

pytestmark = [pytest.mark.contract, pytest.mark.django_db]

OWN = ["my_work", "attention", "project_overview", "upcoming_dates", "external_work", "my_phase"]
PLANE = ["quick_links", "recents", "my_stickies"]


@pytest.fixture
def url(workspace):
    return f"/api/workspaces/{workspace.slug}/home-preferences/"


def order(client, url):
    rows = client.get(url).json()
    return [row["key"] for row in sorted(rows, key=lambda row: -row["sort_order"])]


def test_order_for_someone_new(session_client, url):
    assert order(session_client, url) == OWN + PLANE
    # Nothing is added a second time
    assert order(session_client, url) == OWN + PLANE


def test_what_someone_has_arranged_stays(session_client, url, workspace, create_user):
    for key, sort_order, is_enabled in (
        ("recents", 20999, True),
        ("quick_links", 999, False),
        ("my_stickies", 5, True),
    ):
        WorkspaceHomePreference.objects.create(
            workspace=workspace, user=create_user, key=key, sort_order=sort_order, is_enabled=is_enabled
        )
    assert order(session_client, url) == [*OWN, "recents", "quick_links", "my_stickies"]
    rows = {row["key"]: row for row in session_client.get(url).json()}
    assert (rows["recents"]["sort_order"], rows["quick_links"]["is_enabled"]) == (20999, False)


def test_the_chosen_phase_is_kept(session_client, url):
    session_client.get(url)
    phase_id = str(uuid4())
    assert session_client.patch(f"{url}my_phase/", {"config": {"phase_id": phase_id}}, format="json").status_code == 200
    session_client.patch(f"{url}my_phase/", {"is_enabled": False}, format="json")
    [row] = [row for row in session_client.get(url).json() if row["key"] == "my_phase"]
    assert (row["config"], row["is_enabled"]) == ({"phase_id": phase_id}, False)
    for config in ({"phase_id": "x"}, {"other": 1}, []):
        assert session_client.patch(f"{url}my_phase/", {"config": config}, format="json").status_code == 400
