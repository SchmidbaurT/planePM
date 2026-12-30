# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Issue, IssueRelation, Project, Workspace
from plane.schmidbaur.models import IssueExtension, Phase, ProjectExtension
from plane.schmidbaur.serializers import PhaseSerializer, PlanningSettingsSerializer
from plane.utils.issue_blocking import set_blockers
from plane.utils.phases import create_default_phases
from plane.utils.portfolio import visible_issues
from plane.utils.resource_booking import lock_resource_workspace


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
