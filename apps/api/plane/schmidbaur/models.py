# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import uuid

from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models
from django.db.models.functions import Lower


class Phase(models.Model):
    """A stage every project runs through, such as design or painting. Kept once per workspace.

    Not a state: the state says how far a work item is, the phase which part of the project it belongs to.
    """

    id = models.UUIDField(default=uuid.uuid4, primary_key=True, editable=False)
    # Created in the migration with ON DELETE CASCADE, see IssueExtension
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="phases", db_constraint=False)
    name = models.CharField(max_length=60)
    short_name = models.CharField(max_length=4)
    color = models.CharField(max_length=7, validators=[RegexValidator(r"^#[0-9A-Fa-f]{6}$")])
    sort_order = models.PositiveIntegerField(default=0)
    # Phases that are switched off stay on the work items that have them, but can no longer be chosen
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_phases"
        ordering = ("sort_order", "name")
        constraints = [
            models.UniqueConstraint("workspace", Lower("name"), name="schmidbaur_phase_unique_name"),
            models.UniqueConstraint("workspace", Lower("short_name"), name="schmidbaur_phase_unique_short_name"),
        ]


class IssueExtension(models.Model):
    """Our own values for a work item, kept apart so that Plane updates do not collide with them.

    A work item without a row has the default values, no code may rely on the row being there.
    """

    # The foreign key is created in the migration with ON DELETE CASCADE. That way a version of the
    # app that does not know this table can still delete work items.
    issue = models.OneToOneField(
        "db.Issue", on_delete=models.CASCADE, primary_key=True, related_name="extension", db_constraint=False
    )
    # The value someone entered. What is shown is worked out in schmidbaur_issue_progress().
    progress = models.PositiveSmallIntegerField(default=0, validators=[MinValueValidator(0), MaxValueValidator(100)])
    phase = models.ForeignKey(
        Phase, on_delete=models.SET_NULL, null=True, blank=True, related_name="issues", db_constraint=False
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_issue_extensions"
        verbose_name = "Issue Extension"
        verbose_name_plural = "Issue Extensions"
