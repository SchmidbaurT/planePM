# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Workspace
from plane.schmidbaur.models import IssueExtension, Phase
from plane.schmidbaur.serializers import PhaseSerializer
from plane.utils.phases import create_default_phases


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
