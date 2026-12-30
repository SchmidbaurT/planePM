# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from rest_framework import serializers

from plane.schmidbaur.models import Phase, ProjectExtension, ProjectPhase


class PhaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Phase
        fields = ["id", "name", "short_name", "color", "sort_order", "is_active"]
        read_only_fields = ["id", "sort_order"]

    def _unique(self, field, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("This field may not be blank.", code="blank")
        others = Phase.objects.filter(workspace=self.context["workspace"], **{f"{field}__iexact": value})
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("Already in use.", code="unique")
        return value

    def validate_name(self, value):
        return self._unique("name", value)

    def validate_short_name(self, value):
        return self._unique("short_name", value).upper()

    def validate_color(self, value):
        return value.upper()


class PlanningSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProjectExtension
        fields = ["date_change"]
        extra_kwargs = {"date_change": {"required": True}}


class ProjectPhaseSerializer(serializers.ModelSerializer):
    phase_id = serializers.UUIDField()
    owner_id = serializers.UUIDField(allow_null=True, required=False)

    class Meta:
        model = ProjectPhase
        fields = ["phase_id", "start_date", "end_date", "owner_id", "is_needed"]
        # The project comes from the address, so the view makes sure that there is one row per phase
        validators = []
