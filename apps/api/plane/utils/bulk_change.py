# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Changing several work items at once, all of them or none."""

import json
from collections import defaultdict
from functools import partial

from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from plane.app.serializers import IssueCreateSerializer
from plane.bgtasks.issue_activities_task import issue_activity
from plane.bgtasks.webhook_task import model_activity
from plane.db.models import Issue, IssueAssignee, IssueRelation, ProjectMember
from plane.utils.resource_booking import lock_resource_workspace

MAX_ITEMS = 500
FIELDS = ("state_id", "priority", "phase_id", "assignee_ids")


class ItemSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    state_id = serializers.UUIDField(required=False)
    priority = serializers.ChoiceField(choices=[value for value, _ in Issue.PRIORITY_CHOICES], required=False)
    phase_id = serializers.UUIDField(required=False, allow_null=True)
    # Takes the place of the people who are assigned so far
    assignee_ids = serializers.ListField(child=serializers.UUIDField(), required=False, max_length=100)


class UpdateSerializer(ItemSerializer):
    # Joins the people who are assigned so far
    add_assignee_ids = serializers.ListField(child=serializers.UUIDField(), required=False, max_length=100)

    def validate(self, update):
        if "assignee_ids" in update and "add_assignee_ids" in update:
            raise serializers.ValidationError("Assignees are either replaced or added.")
        if len(update) < 2:
            raise serializers.ValidationError("Nothing to change.")
        return update


class BulkChangeSerializer(serializers.Serializer):
    updates = UpdateSerializer(many=True, allow_empty=False, max_length=MAX_ITEMS)
    # Values that must still be in place, so that undoing does not overwrite the change of someone else
    current = ItemSerializer(many=True, required=False, max_length=5000)

    def validate_updates(self, updates):
        if len({update["id"] for update in updates}) != len(updates):
            raise serializers.ValidationError("Duplicate work item.")
        return updates


class BulkChangeRefused(Exception):
    """One of the work items cannot be changed like this, so none of them is."""

    def __init__(self, code, issue=None):
        self.code, self.issue = code, issue


def _read(project, ids):
    """What can be changed here, for every work item."""
    assignees = defaultdict(list)
    for issue_id, assignee_id in (
        IssueAssignee.objects.filter(project=project, issue_id__in=ids, assignee__member_project__project=project)
        .filter(assignee__member_project__is_active=True, assignee__member_project__deleted_at__isnull=True)
        .order_by("created_at", "id")
        .values_list("issue_id", "assignee_id")
    ):
        assignees[issue_id].append(assignee_id)
    return {
        row["id"]: {
            "state_id": row["state_id"],
            "priority": row["priority"],
            "phase_id": row["extension__phase_id"],
            "assignee_ids": assignees[row["id"]],
        }
        for row in Issue.issue_objects.filter(project=project, id__in=ids).values(
            "id", "state_id", "priority", "extension__phase_id"
        )
    }


def _with_sub_issues(project, ids):
    """The work items and everything below them that has no phase yet and would take it over."""
    children = defaultdict(list)
    for issue_id, parent_id in Issue.objects.filter(project=project, parent__isnull=False).values_list(
        "id", "parent_id"
    ):
        children[parent_id].append(issue_id)
    seen, queue = set(), list(ids)
    while queue:
        issue_id = queue.pop()
        if issue_id not in seen:
            seen.add(issue_id)
            queue.extend(children[issue_id])
    return seen


def _from_the_bottom_up(issues):
    """Sub-work items first. A parent hands its phase down, which would be in their history twice otherwise."""

    def depth(issue):
        seen = set()
        while issue and issue.id not in seen:
            seen.add(issue.id)
            issue = issues.get(issue.parent_id)
        return len(seen)

    return sorted(issues, key=lambda issue_id: -depth(issues[issue_id]))


def _is_same(field, first, second):
    return set(first) == set(second) if field == "assignee_ids" else first == second


def _code(error):
    """Our own reasons have a code, everything else is an invalid value."""
    detail = error.detail
    code = detail.get("code") if isinstance(detail, dict) else None
    if isinstance(code, list):
        code = code[0]
    return str(code) if code else "INVALID"


@transaction.atomic
def change_issues(project, request, data, origin=None):
    """Saves every change by the rules for a single work item.

    Returns what is different now and what it was, and whether that can be taken back: finishing a work item
    releases the ones that were blocked by it for good.
    """
    lock_resource_workspace(project.workspace_id)
    updates = {update["id"]: update for update in data["updates"]}
    issues = {
        issue.id: issue
        for issue in Issue.issue_objects.select_for_update(of=("self",))
        .filter(project=project, id__in=updates)
        .select_related("state", "project", "workspace")
        .order_by("id")
    }
    if len(issues) != len(updates):
        raise BulkChangeRefused("NOT_FOUND")

    watched = set(updates) | {item["id"] for item in data.get("current", [])}
    if any(update.get("phase_id") for update in updates.values()):
        watched |= _with_sub_issues(project, updates)
    blocked = IssueRelation.objects.filter(
        relation_type="blocked_by", related_issue_id__in=updates, issue__project=project
    )
    blocked_before = set(blocked.values_list("issue_id", flat=True))
    watched |= blocked_before
    before = _read(project, watched)
    for item in data.get("current", []):
        now = before.get(item["id"])
        if now is None or any(not _is_same(key, item[key], now[key]) for key in FIELDS if key in item):
            raise BulkChangeRefused("CHANGED_MEANWHILE")

    people = {
        person
        for update in updates.values()
        for key in ("assignee_ids", "add_assignee_ids")
        for person in update.get(key, [])
    }
    members = ProjectMember.objects.filter(project=project, is_active=True, role__gte=15, member_id__in=people)
    if people - set(members.values_list("member_id", flat=True)):
        raise BulkChangeRefused("ASSIGNEE_UNAVAILABLE")

    wanted = {}
    for issue_id, update in updates.items():
        values = {key: update[key] for key in FIELDS if key in update}
        if "add_assignee_ids" in update:
            so_far = before[issue_id]["assignee_ids"]
            values["assignee_ids"] = list(dict.fromkeys([*so_far, *update["add_assignee_ids"]]))
        # What is the same already is not saved again, and nobody is told about it
        values = {key: value for key, value in values.items() if not _is_same(key, value, before[issue_id][key])}
        if values:
            wanted[issue_id] = json.loads(json.dumps(values, cls=DjangoJSONEncoder))

    for issue_id in _from_the_bottom_up(issues):
        values, issue = wanted.get(issue_id), issues[issue_id]
        if not values:
            continue
        serializer = IssueCreateSerializer(
            issue, data=values, partial=True, context={"project_id": project.id, "request": request}
        )
        try:
            serializer.is_valid(raise_exception=True)
            serializer.save()
        except serializers.ValidationError as error:
            raise BulkChangeRefused(_code(error), issue) from error

    after = _read(project, watched)
    items = []
    for issue_id, old in before.items():
        new = after.get(issue_id, old)
        changed = [key for key in FIELDS if not _is_same(key, old[key], new[key])]
        if changed:
            items.append(
                {
                    "id": issue_id,
                    **{key: new[key] for key in changed},
                    "old": {key: old[key] for key in changed},
                }
            )
    _report(project, request.user, wanted, before, origin)
    return {"items": items, "can_undo": blocked_before == set(blocked.values_list("issue_id", flat=True))}


def _report(project, user, wanted, before, origin):
    """History, notifications and webhooks, the same as for a single work item."""
    epoch = int(timezone.now().timestamp())
    for issue_id, values in wanted.items():
        current = json.dumps({"id": issue_id, **before[issue_id]}, cls=DjangoJSONEncoder)
        transaction.on_commit(
            partial(
                issue_activity.delay,
                type="issue.activity.updated",
                requested_data=json.dumps(values),
                actor_id=str(user.id),
                issue_id=str(issue_id),
                project_id=str(project.id),
                current_instance=current,
                epoch=epoch,
                notification=True,
                origin=origin,
            )
        )
        transaction.on_commit(
            partial(
                model_activity.delay,
                model_name="issue",
                model_id=str(issue_id),
                requested_data=values,
                current_instance=current,
                actor_id=user.id,
                slug=project.workspace.slug,
                origin=origin,
            )
        )
