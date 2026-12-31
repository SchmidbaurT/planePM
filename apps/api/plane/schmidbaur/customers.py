# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Customers, and which one a project belongs to."""

from hashlib import sha256

from django.db.models import Count, Q
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Project, Workspace, WorkspaceMember
from plane.schmidbaur.models import Customer, ProjectExtension
from plane.utils.portfolio import visible_projects

# Pictures begin with these bytes. SVG is left out because it can contain scripts.
IMAGE_TYPES = {
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
}
MAX_LOGO_SIZE = 500 * 1024


def get_image_type(data):
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return next((kind for start, kind in IMAGE_TYPES.items() if data.startswith(start)), None)


class CustomerSerializer(serializers.ModelSerializer):
    logo_url = serializers.SerializerMethodField()
    project_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Customer
        fields = [
            "id",
            "name",
            "number",
            "contact_name",
            "contact_email",
            "contact_phone",
            "note",
            "is_active",
            "logo_url",
            "project_count",
        ]
        read_only_fields = ["id"]

    def get_logo_url(self, customer):
        if not customer.logo_version:
            return None
        slug = self.context["workspace"].slug
        return f"/api/workspaces/{slug}/customers/{customer.id}/logo/?v={customer.logo_version}"

    def validate_name(self, value):
        value = value.strip()
        others = Customer.objects.filter(workspace=self.context["workspace"], name__iexact=value)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("Already in use.", code="unique")
        return value


class CustomerNameSerializer(CustomerSerializer):
    """What guests may see of a customer"""

    class Meta(CustomerSerializer.Meta):
        fields = ["id", "name", "is_active", "logo_url"]


def get_customers(workspace):
    # The picture is only read when it is asked for
    in_use = Count("projects", filter=Q(projects__project__deleted_at__isnull=True))
    return Customer.objects.filter(workspace=workspace).defer("logo").annotate(project_count=in_use)


class CustomersEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        customers = get_customers(workspace)
        is_guest = WorkspaceMember.objects.filter(
            workspace=workspace, member=request.user, is_active=True, role=ROLE.GUEST.value
        ).exists()
        serializer = CustomerSerializer
        if is_guest:
            serializer = CustomerNameSerializer
            customers = customers.filter(projects__project__in=visible_projects(workspace, request.user)).distinct()
        return Response(serializer(customers, many=True, context={"workspace": workspace}).data)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def post(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        serializer = CustomerSerializer(data=request.data, context={"workspace": workspace})
        serializer.is_valid(raise_exception=True)
        serializer.save(workspace=workspace)
        return Response(serializer.data, status=201)


class CustomerEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def patch(self, request, slug, customer_id):
        workspace = get_object_or_404(Workspace, slug=slug)
        customer = get_object_or_404(get_customers(workspace), pk=customer_id)
        serializer = CustomerSerializer(customer, data=request.data, partial=True, context={"workspace": workspace})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def delete(self, request, slug, customer_id):
        customer = get_object_or_404(get_customers(get_object_or_404(Workspace, slug=slug)), pk=customer_id)
        if customer.project_count:
            return Response({"code": "CUSTOMER_IN_USE"}, status=409)
        customer.delete()
        return Response(status=204)


class CustomerLogoEndpoint(BaseAPIView):
    parser_classes = [MultiPartParser]

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug, customer_id):
        customer = get_object_or_404(Customer, workspace__slug=slug, pk=customer_id)
        if not customer.logo:
            raise Http404
        response = HttpResponse(bytes(customer.logo), content_type=customer.logo_type)
        response["Cache-Control"] = "private, max-age=31536000, immutable"
        response["X-Content-Type-Options"] = "nosniff"
        response["Content-Security-Policy"] = "default-src 'none'"
        return response

    def _save(self, slug, customer_id, data, kind):
        workspace = get_object_or_404(Workspace, slug=slug)
        customer = get_object_or_404(get_customers(workspace), pk=customer_id)
        customer.logo = data
        customer.logo_type = kind
        customer.logo_version = sha256(data).hexdigest()[:12] if data else ""
        customer.save(update_fields=["logo", "logo_type", "logo_version", "updated_at"])
        return Response(CustomerSerializer(customer, context={"workspace": workspace}).data)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def put(self, request, slug, customer_id):
        file = request.FILES.get("logo")
        if file is None or file.size > MAX_LOGO_SIZE:
            raise ValidationError({"code": "LOGO_TOO_LARGE" if file else "LOGO_MISSING"})
        data = file.read()
        # What the file calls itself does not count
        kind = get_image_type(data)
        if kind is None:
            raise ValidationError({"code": "LOGO_INVALID"})
        return self._save(slug, customer_id, data, kind)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER], level="WORKSPACE")
    def delete(self, request, slug, customer_id):
        return self._save(slug, customer_id, None, "")


class ProjectProfileSerializer(serializers.ModelSerializer):
    project_id = serializers.UUIDField(read_only=True)
    customer_id = serializers.UUIDField(allow_null=True, required=False)

    class Meta:
        model = ProjectExtension
        fields = ["project_id", "customer_id", "uses_customer_logo"]

    def validate_customer_id(self, value):
        if value and not Customer.objects.filter(workspace=self.context["workspace"], pk=value).exists():
            raise serializers.ValidationError("Unknown customer.")
        return value


class ProjectProfilesEndpoint(BaseAPIView):
    """Our own details of all projects at once, as they are shown wherever a project is."""

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST], level="WORKSPACE")
    def get(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        profiles = ProjectExtension.objects.filter(project__in=visible_projects(workspace, request.user))
        return Response(ProjectProfileSerializer(profiles, many=True).data)


class ProjectProfileEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def patch(self, request, slug, project_id):
        project = get_object_or_404(Project.objects.select_related("workspace"), workspace__slug=slug, pk=project_id)
        extension = ProjectExtension.objects.filter(project=project).first() or ProjectExtension(project=project)
        serializer = ProjectProfileSerializer(
            extension, data=request.data, partial=True, context={"workspace": project.workspace}
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
