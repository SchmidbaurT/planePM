# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.app.views.project.milestone import milestone_data, milestone_queryset
from plane.db.models import Issue, IssueRelation, Project, ProjectMember, Workspace
from plane.schmidbaur.models import (
    CalendarEntry,
    IssueExtension,
    Phase,
    ProjectExtension,
    ProjectPhase,
    WorkCalendar,
)
from plane.schmidbaur.serializers import (
    CalendarEntrySerializer,
    PhaseSerializer,
    PlanningSettingsSerializer,
    ProjectPhaseSerializer,
)
from plane.utils.issue_blocking import set_blockers
from plane.utils.phases import create_default_phases
from plane.utils.portfolio import visible_issues
from plane.utils.resource_booking import lock_resource_workspace
from plane.utils.work_calendar import HOLIDAYS, get_years


class PhaseBaseView(BaseAPIView):
    def lock_workspace(self):
        """Two changes to the list at the same time must not end up with the same position."""
        return get_object_or_404(Workspace.objects.select_for_update(of=("self",)), slug=self.kwargs["slug"])

    def list_response(self, workspace, status=200):
        return Response(PhaseSerializer(Phase.objects.filter(workspace=workspace), many=True).data, status=status)


class PhasesEndpoint(PhaseBaseView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        return self.list_response(get_object_or_404(Workspace, slug=slug))

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    @transaction.atomic
    def post(self, request, slug):
        workspace = self.lock_workspace()
        serializer = PhaseSerializer(data=request.data, context={"workspace": workspace})
        serializer.is_valid(raise_exception=True)
        last = Phase.objects.filter(workspace=workspace).order_by("-sort_order").first()
        serializer.save(workspace=workspace, sort_order=last.sort_order + 1 if last else 1)
        return Response(serializer.data, status=201)


class PhaseEndpoint(PhaseBaseView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    @transaction.atomic
    def patch(self, request, slug, phase_id):
        workspace = self.lock_workspace()
        phase = get_object_or_404(Phase, workspace=workspace, pk=phase_id)
        serializer = PhaseSerializer(phase, data=request.data, partial=True, context={"workspace": workspace})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    @transaction.atomic
    def delete(self, request, slug, phase_id):
        phase = get_object_or_404(Phase, workspace=self.lock_workspace(), pk=phase_id)
        if IssueExtension.objects.filter(phase=phase, issue__deleted_at__isnull=True).exists():
            raise serializers.ValidationError({"code": "PHASE_IN_USE"})
        phase.delete()
        return Response(status=204)


class PhaseOrderEndpoint(PhaseBaseView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    @transaction.atomic
    def post(self, request, slug):
        workspace = self.lock_workspace()
        phases = {str(phase.id): phase for phase in Phase.objects.filter(workspace=workspace)}
        ids = request.data.get("phase_ids")
        if not isinstance(ids, list) or sorted(map(str, ids)) != sorted(phases):
            raise serializers.ValidationError({"code": "PHASES_CHANGED"})
        for position, phase_id in enumerate(ids, 1):
            phases[str(phase_id)].sort_order = position
        Phase.objects.bulk_update(phases.values(), ["sort_order"])
        return self.list_response(workspace)


class DefaultPhasesEndpoint(PhaseBaseView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    @transaction.atomic
    def post(self, request, slug):
        workspace = self.lock_workspace()
        if Phase.objects.filter(workspace=workspace).exists():
            raise serializers.ValidationError({"code": "PHASES_EXIST"})
        create_default_phases(workspace)
        return self.list_response(workspace, status=201)


class PlanningSettingsEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id):
        extension = ProjectExtension.objects.filter(project_id=project_id, project__workspace__slug=slug).first()
        return Response(PlanningSettingsSerializer(extension or ProjectExtension()).data)

    @allow_permission([ROLE.ADMIN])
    def patch(self, request, slug, project_id):
        project = get_object_or_404(Project, workspace__slug=slug, pk=project_id)
        serializer = PlanningSettingsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ProjectExtension.objects.update_or_create(project=project, defaults=serializer.validated_data)
        return Response(serializer.data)


class ConvertBlockersEndpoint(BaseAPIView):
    """Turns "blocked by" into "starts after the end of", for relations that were only meant as an order."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    @transaction.atomic
    def post(self, request, slug, project_id):
        ids = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=1000).run_validation(
            request.data.get("relation_ids")
        )
        project = get_object_or_404(Project.objects.select_related("workspace"), workspace__slug=slug, pk=project_id)
        lock_resource_workspace(project.workspace_id)
        visible = visible_issues(project.workspace, request.user)
        relations = list(
            IssueRelation.objects.filter(
                pk__in=ids, relation_type="blocked_by", issue__project=project, related_issue__in=visible
            )
        )
        if len(relations) != len(set(ids)):
            raise serializers.ValidationError({"code": "RELATIONS_CHANGED"})
        sources = {}
        for relation in relations:
            sources.setdefault(relation.issue_id, set()).add(relation.related_issue_id)
        for issue_id, converted in sources.items():
            blockers = set(
                IssueRelation.objects.filter(issue_id=issue_id, relation_type="blocked_by").values_list(
                    "related_issue_id", flat=True
                )
            )
            set_blockers(Issue.objects.get(pk=issue_id), blockers - converted, request.user)
            for source_id in converted:
                IssueRelation.objects.get_or_create(
                    issue_id=source_id,
                    related_issue_id=issue_id,
                    relation_type="finish_to_start",
                    defaults={
                        "project": project,
                        "workspace": project.workspace,
                        "created_by": request.user,
                        "updated_by": request.user,
                    },
                )
        return Response({"converted": len(relations)})


class PhasePlanEndpoint(BaseAPIView):
    """The agreed period of each phase in a project, who is responsible, and whether it is needed at all."""

    def plan_response(self, project_id):
        return Response(ProjectPhaseSerializer(ProjectPhase.objects.filter(project_id=project_id), many=True).data)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id):
        return self.plan_response(get_object_or_404(Project, workspace__slug=slug, pk=project_id).pk)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    @transaction.atomic
    def patch(self, request, slug, project_id):
        """Takes several phases at once, all of them are saved or none."""
        project = get_object_or_404(
            Project.objects.select_for_update(of=("self",)), workspace__slug=slug, pk=project_id
        )
        serializer = ProjectPhaseSerializer(data=request.data, many=True, partial=True)
        serializer.is_valid(raise_exception=True)
        changes = {item.get("phase_id"): item for item in serializer.validated_data}
        if len(changes) != len(serializer.validated_data) or (
            Phase.objects.filter(workspace_id=project.workspace_id, id__in=changes).count() != len(changes)
        ):
            raise serializers.ValidationError({"code": "PHASE_UNAVAILABLE"})
        plans = {plan.phase_id: plan for plan in ProjectPhase.objects.filter(project=project, phase_id__in=changes)}
        for phase_id, change in changes.items():
            plan = plans.get(phase_id) or ProjectPhase(project=project, phase_id=phase_id)
            for field, value in change.items():
                setattr(plan, field, value)
            if plan.start_date and plan.end_date and plan.start_date > plan.end_date:
                raise serializers.ValidationError({"code": "PERIOD_INVALID"})
            if (
                change.get("owner_id")
                and not ProjectMember.objects.filter(
                    project=project, member_id=change["owner_id"], is_active=True, role__gte=ROLE.MEMBER.value
                ).exists()
            ):
                raise serializers.ValidationError({"code": "OWNER_UNAVAILABLE"})
            plan.save()
        return self.plan_response(project_id)


class CalendarEndpoint(BaseAPIView):
    """Public holidays with their dates over the years, and the periods the workspace has entered."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        calendar = WorkCalendar.objects.filter(workspace=workspace).first()
        ignored = calendar.ignored_holidays if calendar else []
        years = get_years(timezone.localdate())
        holidays = [
            {"key": key, "name": name, "is_active": key not in ignored, "dates": [get_date(year) for year in years]}
            for key, (name, get_date) in HOLIDAYS.items()
        ]
        entries = CalendarEntrySerializer(CalendarEntry.objects.filter(workspace=workspace), many=True).data
        return Response({"holidays": holidays, "entries": entries})


class CalendarHolidayEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    @transaction.atomic
    def patch(self, request, slug, key):
        if key not in HOLIDAYS:
            raise Http404
        is_active = serializers.BooleanField().run_validation(request.data.get("is_active", serializers.empty))
        workspace = get_object_or_404(Workspace.objects.select_for_update(of=("self",)), slug=slug)
        calendar, _ = WorkCalendar.objects.get_or_create(workspace=workspace)
        others = [item for item in calendar.ignored_holidays if item != key]
        calendar.ignored_holidays = others if is_active else [*others, key]
        calendar.save()
        return Response(status=204)


class CalendarEntriesEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def post(self, request, slug):
        serializer = CalendarEntrySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(workspace=get_object_or_404(Workspace, slug=slug))
        return Response(serializer.data, status=201)


class CalendarEntryEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def patch(self, request, slug, entry_id):
        entry = get_object_or_404(CalendarEntry, workspace__slug=slug, pk=entry_id)
        serializer = CalendarEntrySerializer(entry, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def delete(self, request, slug, entry_id):
        get_object_or_404(CalendarEntry, workspace__slug=slug, pk=entry_id).delete()
        return Response(status=204)


class WorkspaceMilestonesEndpoint(BaseAPIView):
    """The milestones of all projects, without the parts that only their dialog needs."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        milestones = (
            milestone_queryset(workspace, request.user)
            .select_related("project", "owner", "extension")
            .prefetch_related("issues")
        )
        rows = [milestone_data(milestone) for milestone in milestones]
        for row in rows:
            del row["history"], row["description"]
        return Response(rows)
