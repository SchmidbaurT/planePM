# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Schedules for the customer: look at a draft, release it as the next revision, and get the old ones again."""

from hashlib import sha256

from django.db import transaction
from django.db.models.functions import Length
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Project, Workspace
from plane.schmidbaur.models import CustomerPlan, DocumentSettings
from plane.utils.customer_plan import (
    DEFAULT_OPTIONS,
    DETAILS,
    LANGUAGES,
    PAGE_SIZES,
    apply_options,
    create_pdf,
    get_changes,
    get_company_line,
    get_document_id,
    get_file_name,
    get_revision,
    get_timezone,
    read_schedule,
)
from plane.utils.exception_logger import log_exception
from plane.utils.live_pdf import PdfUnavailable


class HiddenField(serializers.ListField):
    child = serializers.UUIDField()
    max_length = 500

    def to_internal_value(self, data):
        return sorted({str(value) for value in super().to_internal_value(data)})


class PlanOptionsSerializer(serializers.Serializer):
    language = serializers.ChoiceField(choices=LANGUAGES, default=DEFAULT_OPTIONS["language"])
    page_size = serializers.ChoiceField(choices=PAGE_SIZES, default=DEFAULT_OPTIONS["page_size"])
    detail = serializers.ChoiceField(choices=DETAILS, default=DEFAULT_OPTIONS["detail"])
    shows_progress = serializers.BooleanField(default=DEFAULT_OPTIONS["shows_progress"])
    hidden_phases = HiddenField(default=list)
    hidden_milestones = HiddenField(default=list)


class CreatePlanSerializer(serializers.Serializer):
    options = PlanOptionsSerializer()
    reason = serializers.CharField(max_length=300, allow_blank=True, default="")


class DocumentSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = DocumentSettings
        fields = ["company_line"]


def _describe(plan):
    revision = get_revision(plan.number)
    return {
        "id": str(plan.id),
        "revision": revision,
        "document_id": plan.document_id,
        "reason": plan.reason,
        "changes": plan.changes,
        "language": plan.options["language"],
        "created_at": plan.created_at,
        "created_by_name": plan.created_by_name,
        "file_name": get_file_name(plan.document_id, plan.options["language"], revision),
        "size": plan.size,
    }


def _get_plans(project):
    # The files are only read when one of them is asked for
    return CustomerPlan.objects.filter(project=project).defer("pdf").annotate(size=Length("pdf"))


def send_pdf(pdf, file_name, is_download=False):
    response = HttpResponse(pdf, content_type="application/pdf")
    # Only letters, digits and a few signs are in there, see get_file_name()
    response["Content-Disposition"] = f'{"attachment" if is_download else "inline"}; filename="{file_name}"'
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response


class PdfEndpoint(BaseAPIView):
    """Anything that needs the service for PDFs"""

    def handle_exception(self, exc):
        if isinstance(exc, PdfUnavailable):
            log_exception(exc)
            return Response({"code": "PDF_UNAVAILABLE"}, status=503)
        return super().handle_exception(exc)

    def create(self, request, project, is_release):
        serializer = CreatePlanSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        options, reason = serializer.validated_data["options"], serializer.validated_data["reason"].strip()
        moment = timezone.now().astimezone(get_timezone(project, request.user))
        plans = list(_get_plans(project))
        number = plans[0].number + 1 if plans else 1
        revision, document_id = get_revision(number), get_document_id(project)
        schedule = apply_options(read_schedule(project), options)
        changes = get_changes(plans[0].content, schedule) if plans else []
        # A draft shows as well what will be said about the changes
        history = [{"revision": revision, "date": moment.date().isoformat(), "reason": reason, "changes": changes}] + [
            {
                "revision": get_revision(plan.number),
                "date": plan.created_at.astimezone(moment.tzinfo).date().isoformat(),
                "reason": plan.reason,
                "changes": plan.changes,
            }
            for plan in plans
        ]
        pdf = create_pdf(
            project, schedule, options, history, document_id, moment, revision=revision if is_release else None
        )
        if not is_release:
            return send_pdf(pdf, get_file_name(document_id, options["language"]))
        user = request.user
        plan = CustomerPlan.objects.create(
            project=project,
            number=number,
            document_id=document_id,
            reason=reason,
            options=options,
            content={key: schedule[key] for key in ("phases", "milestones")},
            changes=changes,
            pdf=pdf,
            checksum=sha256(pdf).hexdigest(),
            created_by=user,
            created_by_name=f"{user.first_name} {user.last_name}".strip() or user.display_name,
            created_at=moment,
        )
        plan.size = len(pdf)
        return Response(_describe(plan), status=201)


class CustomerPlansEndpoint(PdfEndpoint):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def get(self, request, slug, project_id):
        project = get_object_or_404(Project, workspace__slug=slug, pk=project_id)
        plans = list(_get_plans(project))
        options = {**DEFAULT_OPTIONS, **(plans[0].options if plans else {})}
        schedule = read_schedule(project)
        return Response(
            {
                "plans": [_describe(plan) for plan in plans],
                "next_revision": get_revision(plans[0].number + 1 if plans else 1),
                "document_id": get_document_id(project),
                "company_line": get_company_line(project.workspace_id),
                "options": options,
                "phases": [{key: item[key] for key in ("id", "name", "color")} for item in schedule["phases"]],
                "milestones": [{key: item[key] for key in ("id", "name", "date")} for item in schedule["milestones"]],
                "changes": get_changes(plans[0].content, apply_options(schedule, options)) if plans else [],
            }
        )

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    @transaction.atomic
    def post(self, request, slug, project_id):
        # One after the other, so that no revision is given twice. Work on the project itself does not have to wait.
        project = get_object_or_404(
            Project.objects.select_for_update(of=("self",), no_key=True), workspace__slug=slug, pk=project_id
        )
        return self.create(request, project, is_release=True)


class CustomerPlanPreviewEndpoint(PdfEndpoint):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def post(self, request, slug, project_id):
        project = get_object_or_404(Project, workspace__slug=slug, pk=project_id)
        return self.create(request, project, is_release=False)


class CustomerPlanFileEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def get(self, request, slug, project_id, plan_id):
        plan = get_object_or_404(CustomerPlan, project__workspace__slug=slug, project_id=project_id, pk=plan_id)
        file_name = get_file_name(plan.document_id, plan.options["language"], get_revision(plan.number))
        return send_pdf(bytes(plan.pdf), file_name, is_download="download" in request.query_params)


class DocumentSettingsEndpoint(BaseAPIView):
    @allow_permission([ROLE.ADMIN], level="WORKSPACE")
    def patch(self, request, slug):
        workspace = get_object_or_404(Workspace, slug=slug)
        serializer = DocumentSettingsSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        DocumentSettings.objects.update_or_create(workspace=workspace, defaults=serializer.validated_data)
        return Response({"company_line": get_company_line(workspace.id)})
