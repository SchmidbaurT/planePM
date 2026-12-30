# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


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
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "schmidbaur_issue_extensions"
        verbose_name = "Issue Extension"
        verbose_name_plural = "Issue Extensions"
