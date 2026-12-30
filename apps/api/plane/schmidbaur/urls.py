# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from plane.schmidbaur.views import DefaultPhasesEndpoint, PhaseEndpoint, PhaseOrderEndpoint, PhasesEndpoint

urlpatterns = [
    path("workspaces/<str:slug>/phases/", PhasesEndpoint.as_view(), name="phases"),
    path("workspaces/<str:slug>/phases/order/", PhaseOrderEndpoint.as_view(), name="phase-order"),
    path("workspaces/<str:slug>/phases/defaults/", DefaultPhasesEndpoint.as_view(), name="default-phases"),
    path("workspaces/<str:slug>/phases/<uuid:phase_id>/", PhaseEndpoint.as_view(), name="phase"),
]
