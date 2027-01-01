# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Moves the plan of a template to new dates, day by day in working days."""

from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from datetime import date

from rest_framework.exceptions import ValidationError

from plane.utils.scheduling import add_workdays, is_workday, next_workday, subtract_workdays
from plane.utils.work_calendar import get_days_off

# About twenty years, more is a mistake in one of the dates
MAX_WORKDAYS = 5000


@dataclass
class PlanShift:
    """Every task keeps its duration and its distance to the others in working days.

    The tenth working day of the old plan becomes the tenth working day of the new one. That way nothing falls on a
    weekend or a holiday, and what came after something else still does.
    """

    first: date
    start: date
    old_days_off: frozenset
    new_days_off: frozenset

    def __post_init__(self):
        self.old_days = [next_workday(self.first, self.old_days_off)]
        self.new_days = [next_workday(self.start, self.new_days_off)]

    @staticmethod
    def _grow(days, is_enough, days_off):
        while not is_enough(days):
            if len(days) > MAX_WORKDAYS:
                raise ValidationError({"template_start_date": "The plan is too long."})
            days.append(add_workdays(days[-1], 1, days_off))

    def _new_day(self, position):
        self._grow(self.new_days, lambda days: len(days) > position, self.new_days_off)
        return self.new_days[position]

    def position(self, day, is_end=False):
        """How many working days after the first one it is. On a day off it starts later and ends earlier."""
        self._grow(self.old_days, lambda days: days[-1] >= day, self.old_days_off)
        return max(0, bisect_right(self.old_days, day) - 1 if is_end else bisect_left(self.old_days, day))

    def move(self, day, is_end=False):
        return day and self._new_day(self.position(day, is_end))

    def move_span(self, start, end):
        new_start, new_end = self.move(start), self.move(end, is_end=True)
        # Something that only takes a weekend still takes a day
        return new_start, max(new_start, new_end) if new_start and new_end else new_end


def _date(value):
    return date.fromisoformat(value[:10]) if value else None


def get_delivery(snapshot):
    """The last delivery of the template, or else the last day of its plan."""
    deliveries = [item["target_date"] for item in snapshot.get("milestones", []) if item.get("kind") == "delivery"]
    return _date(max(deliveries)) if deliveries else get_last_day(snapshot)


def get_last_day(snapshot):
    days = [item["target_date"] or item["start_date"] for item in snapshot["issues"] + snapshot["modules"]]
    days += [item.get("end_date") or item["target_date"] for item in snapshot.get("milestones", [])]
    return _date(max((day for day in days if day), default=None))


def plan_template(template, start=None, delivery=None):
    """How the dates of the template move, None if it has none. Either the first day or the delivery is given."""
    snapshot = template.snapshot
    first = _date(snapshot["base_date"])
    if first is None:
        return None
    if start is None and delivery is None:
        raise ValidationError({"template_start_date": "A new start date is required."})
    old_days_off = get_days_off(template.workspace_id, first)
    new_days_off = get_days_off(template.workspace_id, start or delivery)
    if start is None:
        last = delivery if is_workday(delivery, new_days_off) else subtract_workdays(delivery, 1, new_days_off)
        shift = PlanShift(first, last, old_days_off, new_days_off)
        start = subtract_workdays(last, shift.position(get_delivery(snapshot), is_end=True), new_days_off)
    return PlanShift(first, start, old_days_off, new_days_off)


def move_milestone(plan, item, delivery=None, snapshot=None):
    """A delivery that was asked for stays on that day, even if there is no work on it."""
    target = _date(item["target_date"])
    if delivery and item.get("kind") == "delivery" and target == get_delivery(snapshot):
        return delivery
    return plan.move(target, is_end=True)
