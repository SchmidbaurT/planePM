# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Phases of a workspace and which work items belong to them."""

from django.db import transaction
from rest_framework import serializers

from plane.db.models import Issue, IssueActivity

# Checked for being told apart, with red-green colour blindness too. Red is left out on purpose, it stands
# for delivery dates, errors and blocked work.
DEFAULT_PHASES = (
    ("Projektplanung", "PP", "#8C9BA7"),
    ("Konstruktion", "KO", "#1256C6"),
    ("Arbeitsvorbereitung", "AV", "#7BDEF6"),
    ("Einkauf", "EK", "#47137E"),
    ("Fertigung", "FE", "#F67408"),
    ("Lackieren", "LA", "#EC4FEF"),
    ("Endausbau", "EA", "#F0CC18"),
    ("Qualitätssicherung", "QS", "#36B05D"),
    ("Inbetriebnahme", "IB", "#116A69"),
    ("Versand", "VS", "#4F2D19"),
)


def create_default_phases(workspace):
    from plane.schmidbaur.models import Phase

    return Phase.objects.bulk_create(
        [
            Phase(workspace=workspace, name=name, short_name=short_name, color=color, sort_order=position)
            for position, (name, short_name, color) in enumerate(DEFAULT_PHASES, 1)
        ]
    )


def read_phase_id(issue):
    from plane.schmidbaur.models import IssueExtension

    if issue._state.adding:
        return None
    return IssueExtension.objects.filter(pk=issue.pk).values_list("phase_id", flat=True).first()


class PhaseIdField(serializers.UUIDField):
    """Reads the value of with_own_fields() and only asks the database if the work item came without it."""

    def __init__(self, **kwargs):
        if not kwargs.get("read_only"):
            kwargs = {"required": False, "allow_null": True, **kwargs}
        super().__init__(**kwargs)

    def get_attribute(self, instance):
        if isinstance(instance, dict):
            return instance.get("phase_id")
        values = instance.__dict__
        return values["phase_id"] if "phase_id" in values else read_phase_id(instance)


def fill_phase(issues, phase_id, actor):
    """Gives the phase to those of the work items, and of the ones below them, that have none yet."""
    from plane.schmidbaur.models import IssueExtension, Phase

    phase = Phase.objects.get(pk=phase_id)
    seen, current = set(), set(issues)
    while current - seen:
        current -= seen
        seen |= current
        current = set(Issue.objects.filter(parent_id__in=current).values_list("id", flat=True))
    filled = Issue.objects.filter(pk__in=seen, extension__phase__isnull=True)
    filled = list(filled.values("id", "project_id", "workspace_id"))
    IssueExtension.objects.bulk_create(
        [IssueExtension(issue_id=issue["id"], phase=phase) for issue in filled],
        update_conflicts=True,
        unique_fields=["issue"],
        update_fields=["phase", "updated_at"],
        batch_size=500,
    )
    IssueActivity.objects.bulk_create(
        [
            IssueActivity(
                issue_id=issue["id"],
                project_id=issue["project_id"],
                workspace_id=issue["workspace_id"],
                actor=actor,
                verb="updated",
                field="phase",
                old_value="",
                new_value=phase.name,
                new_identifier=phase.id,
                comment="updated the phase to",
            )
            for issue in filled
        ],
        batch_size=500,
    )


@transaction.atomic
def save_phase(issue, phase_id, actor):
    """Stores the phase of a work item. Work items below it without a phase take it over."""
    from plane.schmidbaur.models import IssueExtension, Phase

    if phase_id == read_phase_id(issue):
        return
    if (
        phase_id is not None
        and not Phase.objects.filter(pk=phase_id, workspace_id=issue.workspace_id, is_active=True).exists()
    ):
        raise serializers.ValidationError({"code": "PHASE_UNAVAILABLE"})
    IssueExtension.objects.update_or_create(issue_id=issue.pk, defaults={"phase_id": phase_id})
    if phase_id is not None:
        fill_phase(Issue.objects.filter(parent=issue).values_list("id", flat=True), phase_id, actor)


def inherit_phase(issue, actor):
    """A work item without a phase takes over the one of its parent."""
    phase_id = read_phase_id(issue.parent) if issue.parent_id else None
    if phase_id is not None:
        fill_phase([issue.pk], phase_id, actor)
