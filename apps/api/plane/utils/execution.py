# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Whether a work item is done in our own company or by a supplier."""

from rest_framework import serializers

INTERNAL, EXTERNAL = "internal", "external"
OWN_FIELDS = {"execution": INTERNAL, "supplier": "", "returns_on": None}


def read_execution(issue):
    from plane.schmidbaur.models import IssueExtension

    if not issue._state.adding:
        row = IssueExtension.objects.filter(pk=issue.pk).values(*OWN_FIELDS).first()
        if row:
            return row
    return OWN_FIELDS


class _OwnField:
    """Reads the value of with_own_fields() and only asks the database if the work item came without it."""

    def get_attribute(self, instance):
        if isinstance(instance, dict):
            return instance.get(self.key)
        values = instance.__dict__
        return values[self.key] if self.key in values else read_execution(instance)[self.key]


class ExecutionField(_OwnField, serializers.ChoiceField):
    key = "execution"

    def __init__(self, **kwargs):
        if not kwargs.get("read_only"):
            kwargs = {"required": False, **kwargs}
        super().__init__(choices=[INTERNAL, EXTERNAL], **kwargs)


class SupplierField(_OwnField, serializers.CharField):
    """Only read together with the work item, it is changed with the other details of external work."""

    key = "supplier"

    def __init__(self, **kwargs):
        super().__init__(**{**kwargs, "read_only": True})


class ReturnsOnField(_OwnField, serializers.DateField):
    key = "returns_on"

    def __init__(self, **kwargs):
        super().__init__(**{**kwargs, "read_only": True})


def save_execution(issue, execution):
    from plane.schmidbaur.models import IssueExtension

    if execution != read_execution(issue)["execution"]:
        IssueExtension.objects.update_or_create(issue_id=issue.pk, defaults={"execution": execution})
