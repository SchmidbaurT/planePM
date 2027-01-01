# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The weekly meeting: prepare it, go through the projects, close it, and read what was said in earlier ones."""

import json

from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.db.models import Max
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.views.base import BaseAPIView
from plane.db.models import Workspace
from plane.schmidbaur.customer_plans import PdfEndpoint, send_pdf
from plane.schmidbaur.models import Meeting, MeetingDecision, MeetingProject, MeetingTopic
from plane.utils.meeting import (
    describe_meeting,
    describe_topic,
    get_joined_projects,
    get_name,
    get_snapshot,
    read_meeting,
)
from plane.utils.meeting_pdf import create_meeting_pdf, get_meeting_file_name
from plane.utils.portfolio import visible_issues

PEOPLE = [ROLE.ADMIN, ROLE.MEMBER]


class ProjectNoteSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=4000, allow_blank=True, required=False)
    is_discussed = serializers.BooleanField(required=False)


class TopicSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=500)
    project_id = serializers.UUIDField(allow_null=True, default=None)


class TopicChangeSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=500, required=False)
    is_done = serializers.BooleanField(required=False)


def lock_workspace(slug):
    # One after the other, so that two people can not open or close a meeting at the same moment
    return get_object_or_404(Workspace.objects.select_for_update(of=("self",), no_key=True), slug=slug)


def open_meeting(workspace):
    """The next meeting begins with the first thing that is written down for it."""
    meeting = Meeting.objects.filter(workspace=workspace, closed_at__isnull=True).first()
    if meeting:
        return meeting
    last = Meeting.objects.filter(workspace=workspace).aggregate(last=Max("number"))["last"] or 0
    return Meeting.objects.create(workspace=workspace, number=last + 1)


class MeetingsEndpoint(BaseAPIView):
    @allow_permission(PEOPLE, level="WORKSPACE")
    def get(self, request, slug):
        meetings = Meeting.objects.filter(workspace__slug=slug, closed_at__isnull=False).defer("content", "snapshot")
        return Response([describe_meeting(meeting) for meeting in meetings])


class CurrentMeetingEndpoint(BaseAPIView):
    @allow_permission(PEOPLE, level="WORKSPACE")
    def get(self, request, slug):
        return Response(read_meeting(get_object_or_404(Workspace, slug=slug), request.user))

    @allow_permission(PEOPLE, level="WORKSPACE")
    @transaction.atomic
    def patch(self, request, slug):
        participants = serializers.CharField(max_length=500, allow_blank=True).run_validation(
            request.data.get("participants", "")
        )
        meeting = open_meeting(lock_workspace(slug))
        meeting.participants = participants
        meeting.save(update_fields=["participants"])
        return Response({"participants": participants})


class CloseMeetingEndpoint(BaseAPIView):
    @allow_permission(PEOPLE, level="WORKSPACE")
    @transaction.atomic
    def post(self, request, slug):
        workspace = lock_workspace(slug)
        meeting = open_meeting(workspace)
        # Both as they are at this moment, the minutes never change afterwards
        content = json.loads(json.dumps(read_meeting(workspace, request.user), cls=DjangoJSONEncoder))
        meeting.content = content
        meeting.snapshot = get_snapshot(workspace, content)
        meeting.held_on = timezone.localdate()
        meeting.closed_at = timezone.now()
        meeting.closed_by = request.user
        meeting.closed_by_name = get_name(request.user)
        meeting.save()
        return Response(describe_meeting(meeting), status=201)


def get_closed(slug, meeting_id):
    return get_object_or_404(Meeting, workspace__slug=slug, pk=meeting_id, closed_at__isnull=False)


def get_minutes(meeting, user):
    """Everyone only reads about the projects they belong to, just like on all other pages."""
    joined = {str(value) for value in get_joined_projects(meeting.workspace, user).values_list("id", flat=True)}
    projects = [item for item in meeting.content["projects"] if item["id"] in joined]
    return {**meeting.content, "projects": projects, "meeting": describe_meeting(meeting)}


class MeetingEndpoint(BaseAPIView):
    @allow_permission(PEOPLE, level="WORKSPACE")
    def get(self, request, slug, meeting_id):
        return Response(get_minutes(get_closed(slug, meeting_id), request.user))


class ReopenMeetingEndpoint(BaseAPIView):
    @allow_permission(PEOPLE, level="WORKSPACE")
    @transaction.atomic
    def post(self, request, slug, meeting_id):
        """For when it was closed by mistake. Only the last one, and only while nothing was written for the next."""
        workspace = lock_workspace(slug)
        meeting = get_closed(slug, meeting_id)
        following = Meeting.objects.filter(workspace=workspace, number__gt=meeting.number)
        is_used = (
            following.filter(closed_at__isnull=False).exists()
            or MeetingProject.objects.filter(meeting__in=following).exists()
            or MeetingDecision.objects.filter(meeting__in=following).exists()
            or MeetingTopic.objects.filter(done_in__in=following).exists()
        )
        if is_used:
            return Response({"code": "NEXT_MEETING_STARTED"}, status=409)
        following.delete()
        meeting.closed_at = meeting.closed_by = meeting.held_on = None
        meeting.closed_by_name, meeting.content, meeting.snapshot = "", {}, {}
        meeting.save()
        return Response(status=204)


class MeetingProjectEndpoint(BaseAPIView):
    @allow_permission(PEOPLE, level="WORKSPACE")
    @transaction.atomic
    def patch(self, request, slug, project_id):
        serializer = ProjectNoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        workspace = lock_workspace(slug)
        project = get_object_or_404(get_joined_projects(workspace, request.user), pk=project_id)
        entry, _ = MeetingProject.objects.get_or_create(meeting=open_meeting(workspace), project=project)
        data = serializer.validated_data
        if "note" in data and data["note"] != entry.note:
            entry.note, entry.updated_by_name = data["note"], get_name(request.user)
        entry.is_discussed = data.get("is_discussed", entry.is_discussed)
        entry.save()
        return Response({"note": entry.note, "note_by": entry.updated_by_name, "is_discussed": entry.is_discussed})


class MeetingTopicsEndpoint(BaseAPIView):
    @allow_permission(PEOPLE, level="WORKSPACE")
    def post(self, request, slug):
        serializer = TopicSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        workspace = get_object_or_404(Workspace, slug=slug)
        project_id = serializer.validated_data["project_id"]
        if project_id:
            get_object_or_404(get_joined_projects(workspace, request.user), pk=project_id)
        topic = MeetingTopic.objects.create(
            workspace=workspace,
            project_id=project_id,
            text=serializer.validated_data["text"],
            created_by=request.user,
            created_by_name=get_name(request.user),
        )
        return Response(describe_topic(topic), status=201)


class MeetingTopicEndpoint(BaseAPIView):
    def get_topic(self, request, workspace, topic_id):
        topic = get_object_or_404(MeetingTopic, workspace=workspace, pk=topic_id)
        if topic.project_id:
            get_object_or_404(get_joined_projects(workspace, request.user), pk=topic.project_id)
        # What was settled in a closed meeting stays in its minutes
        get_object_or_404(
            MeetingTopic.objects.exclude(done_in__closed_at__isnull=False, done_in__isnull=False), pk=topic.pk
        )
        return topic

    @allow_permission(PEOPLE, level="WORKSPACE")
    @transaction.atomic
    def patch(self, request, slug, topic_id):
        serializer = TopicChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        workspace = lock_workspace(slug)
        topic = self.get_topic(request, workspace, topic_id)
        data = serializer.validated_data
        topic.text = data.get("text", topic.text)
        if "is_done" in data:
            topic.done_in = open_meeting(workspace) if data["is_done"] else None
        topic.save()
        return Response(describe_topic(topic))

    @allow_permission(PEOPLE, level="WORKSPACE")
    def delete(self, request, slug, topic_id):
        self.get_topic(request, get_object_or_404(Workspace, slug=slug), topic_id).delete()
        return Response(status=204)


class MeetingDecisionsEndpoint(BaseAPIView):
    @allow_permission(PEOPLE, level="WORKSPACE")
    @transaction.atomic
    def post(self, request, slug):
        """Marks a task as decided in this meeting. It is created like any other before."""
        issue_id = serializers.UUIDField().run_validation(request.data.get("issue_id"))
        workspace = lock_workspace(slug)
        joined = get_joined_projects(workspace, request.user)
        issue = get_object_or_404(visible_issues(workspace, request.user), pk=issue_id, project__in=joined)
        MeetingDecision.objects.get_or_create(issue=issue, defaults={"meeting": open_meeting(workspace)})
        return Response(status=204)


class CurrentMeetingPdfEndpoint(PdfEndpoint):
    @allow_permission(PEOPLE, level="WORKSPACE")
    def get(self, request, slug):
        content = read_meeting(get_object_or_404(Workspace, slug=slug), request.user)
        pdf = create_meeting_pdf(content, request.user)
        return send_pdf(pdf, get_meeting_file_name(content), "download" in request.query_params)


class MeetingPdfEndpoint(PdfEndpoint):
    @allow_permission(PEOPLE, level="WORKSPACE")
    def get(self, request, slug, meeting_id):
        content = get_minutes(get_closed(slug, meeting_id), request.user)
        pdf = create_meeting_pdf(content, request.user)
        return send_pdf(pdf, get_meeting_file_name(content), "download" in request.query_params)
