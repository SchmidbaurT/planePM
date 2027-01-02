# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from plane.schmidbaur.bulk_change import BulkChangeEndpoint
from plane.schmidbaur.customer_plans import (
    CustomerPlanFileEndpoint,
    CustomerPlanPreviewEndpoint,
    CustomerPlansEndpoint,
    DocumentSettingsEndpoint,
)
from plane.schmidbaur.customers import (
    CustomerEndpoint,
    CustomerLogoEndpoint,
    CustomersEndpoint,
)
from plane.schmidbaur.external import ExternalWorkEndpoint, SuppliersEndpoint
from plane.schmidbaur.meetings import (
    CloseMeetingEndpoint,
    CurrentMeetingEndpoint,
    CurrentMeetingPdfEndpoint,
    MeetingDecisionsEndpoint,
    MeetingEndpoint,
    MeetingPdfEndpoint,
    MeetingProjectEndpoint,
    MeetingsEndpoint,
    MeetingTopicEndpoint,
    MeetingTopicsEndpoint,
    ReopenMeetingEndpoint,
)
from plane.schmidbaur.outline import OutlineNumbersEndpoint
from plane.schmidbaur.project_profiles import (
    ProjectChangesEndpoint,
    ProjectProfileEndpoint,
    ProjectProfilesEndpoint,
)
from plane.schmidbaur.relations import RelationBufferEndpoint
from plane.schmidbaur.templates import TemplatePreviewEndpoint
from plane.schmidbaur.views import (
    CalendarEndpoint,
    CalendarEntriesEndpoint,
    CalendarEntryEndpoint,
    CalendarHolidayEndpoint,
    ConvertBlockersEndpoint,
    DefaultPhasesEndpoint,
    PhaseEndpoint,
    PhaseOrderEndpoint,
    PhasePlanEndpoint,
    PhasesEndpoint,
    PlanningSettingsEndpoint,
    WorkspaceMilestonesEndpoint,
)

urlpatterns = [
    path("workspaces/<str:slug>/calendar/", CalendarEndpoint.as_view(), name="calendar"),
    path("workspaces/<str:slug>/calendar/entries/", CalendarEntriesEndpoint.as_view(), name="calendar-entries"),
    path(
        "workspaces/<str:slug>/calendar/entries/<uuid:entry_id>/",
        CalendarEntryEndpoint.as_view(),
        name="calendar-entry",
    ),
    path(
        "workspaces/<str:slug>/calendar/holidays/<slug:key>/",
        CalendarHolidayEndpoint.as_view(),
        name="calendar-holiday",
    ),
    path("workspaces/<str:slug>/customers/", CustomersEndpoint.as_view(), name="customers"),
    path("workspaces/<str:slug>/customers/<uuid:customer_id>/", CustomerEndpoint.as_view(), name="customer"),
    path(
        "workspaces/<str:slug>/customers/<uuid:customer_id>/logo/",
        CustomerLogoEndpoint.as_view(),
        name="customer-logo",
    ),
    path("workspaces/<str:slug>/project-profiles/", ProjectProfilesEndpoint.as_view(), name="project-profiles"),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/profile/",
        ProjectProfileEndpoint.as_view(),
        name="project-profile",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/profile/changes/",
        ProjectChangesEndpoint.as_view(),
        name="project-changes",
    ),
    path("workspaces/<str:slug>/milestones/", WorkspaceMilestonesEndpoint.as_view(), name="workspace-milestones"),
    path(
        "workspaces/<str:slug>/relations/<uuid:relation_id>/buffer/",
        RelationBufferEndpoint.as_view(),
        name="relation-buffer",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/bulk-change/",
        BulkChangeEndpoint.as_view(),
        name="bulk-change",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/outline-numbers/",
        OutlineNumbersEndpoint.as_view(),
        name="outline-numbers",
    ),
    path(
        "workspaces/<str:slug>/project-templates/<uuid:template_id>/preview/",
        TemplatePreviewEndpoint.as_view(),
        name="template-preview",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/customer-plans/",
        CustomerPlansEndpoint.as_view(),
        name="customer-plans",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/customer-plans/preview/",
        CustomerPlanPreviewEndpoint.as_view(),
        name="customer-plan-preview",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/customer-plans/<uuid:plan_id>/pdf/",
        CustomerPlanFileEndpoint.as_view(),
        name="customer-plan-file",
    ),
    path("workspaces/<str:slug>/meetings/", MeetingsEndpoint.as_view(), name="meetings"),
    path("workspaces/<str:slug>/meetings/current/", CurrentMeetingEndpoint.as_view(), name="current-meeting"),
    path(
        "workspaces/<str:slug>/meetings/current/pdf/", CurrentMeetingPdfEndpoint.as_view(), name="current-meeting-pdf"
    ),
    path("workspaces/<str:slug>/meetings/current/close/", CloseMeetingEndpoint.as_view(), name="close-meeting"),
    path(
        "workspaces/<str:slug>/meetings/current/projects/<uuid:project_id>/",
        MeetingProjectEndpoint.as_view(),
        name="meeting-project",
    ),
    path("workspaces/<str:slug>/meetings/topics/", MeetingTopicsEndpoint.as_view(), name="meeting-topics"),
    path(
        "workspaces/<str:slug>/meetings/topics/<uuid:topic_id>/", MeetingTopicEndpoint.as_view(), name="meeting-topic"
    ),
    path("workspaces/<str:slug>/meetings/decisions/", MeetingDecisionsEndpoint.as_view(), name="meeting-decisions"),
    path("workspaces/<str:slug>/meetings/<uuid:meeting_id>/", MeetingEndpoint.as_view(), name="meeting"),
    path("workspaces/<str:slug>/meetings/<uuid:meeting_id>/pdf/", MeetingPdfEndpoint.as_view(), name="meeting-pdf"),
    path(
        "workspaces/<str:slug>/meetings/<uuid:meeting_id>/reopen/",
        ReopenMeetingEndpoint.as_view(),
        name="reopen-meeting",
    ),
    path("workspaces/<str:slug>/document-settings/", DocumentSettingsEndpoint.as_view(), name="document-settings"),
    path("workspaces/<str:slug>/suppliers/", SuppliersEndpoint.as_view(), name="suppliers"),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/issues/<uuid:issue_id>/external/",
        ExternalWorkEndpoint.as_view(),
        name="external-work",
    ),
    path("workspaces/<str:slug>/phases/", PhasesEndpoint.as_view(), name="phases"),
    path("workspaces/<str:slug>/phases/order/", PhaseOrderEndpoint.as_view(), name="phase-order"),
    path("workspaces/<str:slug>/phases/defaults/", DefaultPhasesEndpoint.as_view(), name="default-phases"),
    path("workspaces/<str:slug>/phases/<uuid:phase_id>/", PhaseEndpoint.as_view(), name="phase"),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/phase-plan/", PhasePlanEndpoint.as_view(), name="phase-plan"
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/planning-settings/",
        PlanningSettingsEndpoint.as_view(),
        name="planning-settings",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/convert-blockers/",
        ConvertBlockersEndpoint.as_view(),
        name="convert-blockers",
    ),
]
