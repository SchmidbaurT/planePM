# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What is written at the head of a project: customer, numbers, colour, approval."""

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Project, Workspace
from plane.schmidbaur.models import Customer, ProjectChange, ProjectExtension
from plane.utils.portfolio import visible_projects

NUMBERS = ("number_switchgear", "number_systems")
# Changes of these are kept, in the words someone would use
LOGGED = (
    "customer",
    *NUMBERS,
    "kind",
    "corrosion",
    "corrosion_note",
    "color_ral",
    "color_note",
    "approved",
    "approval_note",
)


class ProjectProfileSerializer(serializers.ModelSerializer):
    project_id = serializers.UUIDField(read_only=True)
    customer_id = serializers.UUIDField(allow_null=True, required=False)
    approved_by_name = serializers.CharField(source="approved_by.display_name", default=None, read_only=True)
    # The time and the person are filled in here, nobody can enter them
    is_approved = serializers.BooleanField(write_only=True, required=False)

    class Meta:
        model = ProjectExtension
        fields = [
            "project_id",
            "customer_id",
            "uses_customer_logo",
            *NUMBERS,
            "kind",
            "corrosion",
            "corrosion_note",
            "color_ral",
            "color_note",
            "approved_at",
            "approved_by_name",
            "approval_note",
            "is_approved",
        ]
        read_only_fields = ["approved_at"]

    def validate_customer_id(self, value):
        if value and not Customer.objects.filter(workspace=self.context["workspace"], pk=value).exists():
            raise serializers.ValidationError("Unknown customer.")
        return value

    def validate(self, data):
        for field in NUMBERS:
            if not data.get(field):
                continue
            other = (
                ProjectExtension.objects.filter(
                    project__workspace=self.context["workspace"],
                    project__deleted_at__isnull=True,
                    **{f"{field}__iexact": data[field]},
                )
                .exclude(pk=self.instance.pk)
                .select_related("project")
                .first()
            )
            if other:
                # Someone may not even know that there is a secret project
                visible = visible_projects(self.context["workspace"], self.context["user"])
                name = other.project.name if visible.filter(pk=other.pk).exists() else ""
                raise serializers.ValidationError({"code": "NUMBER_IN_USE", "field": field, "project": name})
        return data

    def update(self, extension, data):
        is_approved = data.pop("is_approved", None)
        if is_approved is not None and is_approved != bool(extension.approved_at):
            extension.approved_at = timezone.now() if is_approved else None
            extension.approved_by = self.context["user"] if is_approved else None
            if not is_approved:
                data.setdefault("approval_note", "")
        return super().update(extension, data)


def _get_values(extension):
    values = {field: str(getattr(extension, field, "") or "") for field in LOGGED}
    values["customer"] = extension.customer.name if extension.customer_id else ""
    values["approved"] = "yes" if extension.approved_at else ""
    return values


class ProjectProfilesEndpoint(BaseAPIView):
    """Our own details of all projects at once, as they are shown wherever a project is."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        profiles = ProjectExtension.objects.filter(
            project__in=visible_projects(workspace, request.user)
        ).select_related("approved_by")
        return Response(ProjectProfileSerializer(profiles, many=True).data)


class ProjectProfileEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    @transaction.atomic
    def patch(self, request, slug, project_id):
        project = get_object_or_404(Project, workspace__slug=slug, pk=project_id)
        # One after the other, or two projects could get the same number at the same moment
        workspace = Workspace.objects.select_for_update(of=("self",)).get(pk=project.workspace_id)
        extension, _ = ProjectExtension.objects.get_or_create(project=project)
        before = _get_values(extension)
        serializer = ProjectProfileSerializer(
            extension, data=request.data, partial=True, context={"workspace": workspace, "user": request.user}
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        extension = ProjectExtension.objects.select_related("customer", "approved_by").get(pk=extension.pk)
        after = _get_values(extension)
        ProjectChange.objects.bulk_create(
            ProjectChange(
                project=project,
                field=field,
                before=before[field],
                after=after[field],
                actor=request.user,
                actor_name=request.user.display_name,
            )
            for field in LOGGED
            if before[field] != after[field]
        )
        return Response(ProjectProfileSerializer(extension).data)


class ProjectChangesEndpoint(BaseAPIView):
    LIMIT = 200

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def get(self, request, slug, project_id):
        changes = ProjectChange.objects.filter(project_id=project_id, project__workspace__slug=slug)
        return Response(
            list(changes.values("id", "field", "before", "after", "actor_name", "created_at")[: self.LIMIT])
        )
