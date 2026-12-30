# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What follows from a change of dates. Only works it out, saving is done in date_changes.py.

Work items are moved to later dates only, never to earlier ones, and keep their length in working days.
"""

from collections import defaultdict, deque
from dataclasses import dataclass, field
from datetime import date, timedelta
from uuid import UUID

FINISH_TO_START = "finish_to_start"
START_TO_START = "start_before"
FINISH_TO_FINISH = "finish_before"
# "blocked_by" is left out on purpose: it says that something is in the way right now, not when it is due
PLANNING_RELATIONS = (FINISH_TO_START, START_TO_START, FINISH_TO_FINISH)

ONE_DAY = timedelta(days=1)


def next_workday(day: date) -> date:
    """The day itself, or the Monday after when it is on a weekend."""
    while day.weekday() > 4:
        day += ONE_DAY
    return day


def add_workdays(day: date, count: int) -> date:
    while count > 0:
        day = next_workday(day + ONE_DAY)
        count -= 1
    return day


def count_workdays(start: date, end: date) -> int:
    """Working days from start to end, both included. Something that only takes a weekend counts as one."""
    days = (end - start).days + 1
    weeks, rest = divmod(days, 7)
    extra = sum((start + timedelta(days=offset)).weekday() < 5 for offset in range(rest))
    return max(1, weeks * 5 + extra)


def has_date_conflict(relation_type, source, target) -> bool:
    """Whether the dates contradict the relation. The one rule for lines, warnings and moving.

    A successor starts on the day after its predecessor ends at the earliest.
    """
    if relation_type in (FINISH_TO_START, "blocked_by"):
        return bool(source.end and target.start and target.start <= source.end)
    if relation_type == START_TO_START:
        return bool(source.start and target.start and target.start < source.start)
    if relation_type == FINISH_TO_FINISH:
        return bool(source.end and target.end and target.end < source.end)
    return False


@dataclass(frozen=True)
class Span:
    start: date | None
    end: date | None


@dataclass(frozen=True)
class Task:
    id: UUID
    span: Span
    parent_id: UUID | None = None
    # Done or cancelled: nothing depends on its dates any more
    is_closed: bool = False
    # Is not moved: work on it has begun, or it belongs to another project
    is_fixed: bool = False


@dataclass(frozen=True)
class Link:
    relation_type: str
    source_id: UUID
    target_id: UUID


@dataclass(frozen=True)
class Change:
    span: Span
    # "relation": predecessor moved, "parent": moved along with its parent, "children": still covers its children
    reason: str
    because_id: UUID


@dataclass
class Plan:
    changes: dict[UUID, Change] = field(default_factory=dict)
    conflicts: list[Link] = field(default_factory=list)
    # The relations go round in a circle, nothing can be worked out
    is_circular: bool = False


def _after(relation_type, source: Span, target: Span) -> Span:
    """The first dates of the target that fit the relation."""
    if relation_type == FINISH_TO_FINISH:
        if target.start is None:
            return Span(None, next_workday(source.end))
        length = count_workdays(target.start, target.end)
        start = next_workday(target.start)
        while add_workdays(start, length - 1) < source.end:
            start = add_workdays(start, 1)
        return Span(start, add_workdays(start, length - 1))
    start = next_workday(source.end + ONE_DAY if relation_type == FINISH_TO_START else source.start)
    if target.end is None:
        return Span(start, None)
    return Span(start, add_workdays(start, count_workdays(target.start, target.end) - 1))


def _shifted(span: Span, days: int) -> Span:
    start = add_workdays(span.start, days)
    return Span(start, add_workdays(start, count_workdays(span.start, span.end) - 1))


def _cover(spans) -> Span:
    return Span(min(span.start for span in spans), max(span.end for span in spans))


def plan_changes(tasks: dict[UUID, Task], links: list[Link], updates: dict[UUID, Span]) -> Plan:
    """What has to move when the work items in updates get new dates."""
    spans = {task_id: task.span for task_id, task in tasks.items()} | updates
    outgoing, children = defaultdict(list), defaultdict(list)
    for link in links:
        if link.source_id in tasks and link.target_id in tasks:
            outgoing[link.source_id].append(link)
    for task in tasks.values():
        if task.parent_id in tasks and task.span.start and task.span.end:
            children[task.parent_id].append(task.id)

    def is_above(upper, lower):
        seen = set()
        while lower in tasks and lower not in seen:
            seen.add(lower)
            lower = tasks[lower].parent_id
            if lower == upper:
                return True
        return False

    links_used = [
        link
        for source_links in outgoing.values()
        for link in source_links
        # A work item cannot wait for one that it is made of
        if not is_above(link.source_id, link.target_id) and not is_above(link.target_id, link.source_id)
    ]
    outgoing = defaultdict(list)
    for link in links_used:
        outgoing[link.source_id].append(link)

    plan = Plan()
    visits = defaultdict(int)
    queue = deque(updates)

    def move(task_id, span, reason, because_id):
        spans[task_id] = span
        plan.changes[task_id] = Change(span, reason, because_id)
        queue.append(task_id)

    while queue:
        task_id = queue.popleft()
        visits[task_id] += 1
        if visits[task_id] > len(tasks) + 1:
            plan.changes, plan.is_circular = {}, True
            break
        task, span = tasks[task_id], spans[task_id]
        reason = plan.changes[task_id].reason if task_id in plan.changes else None

        if not task.is_closed:
            for link in outgoing[task_id]:
                target = tasks[link.target_id]
                if target.is_closed or target.is_fixed or target.id in updates:
                    continue
                if has_date_conflict(link.relation_type, span, spans[target.id]):
                    move(target.id, _after(link.relation_type, span, spans[target.id]), "relation", task_id)

        old = task.span
        is_later = bool(old.start and old.end and span.start and span.end) and (
            span.start > old.start and span.end > old.end
        )
        # What a work item is made of moves along with it
        if is_later and reason != "children":
            days = count_workdays(old.start, span.start) - (1 if old.start.weekday() < 5 else 0)
            for child_id in children[task_id]:
                child = tasks[child_id]
                if child.is_closed or child.is_fixed or child_id in updates:
                    continue
                moved = _shifted(child.span, days)
                if moved.start > spans[child_id].start:
                    move(child_id, moved, "parent", task_id)

        # ... and goes on covering it
        parent = tasks.get(task.parent_id)
        if parent and not parent.is_closed and parent.id not in updates and span.start and span.end:
            now = spans[parent.id]
            if now.start and now.end and children[parent.id]:
                before = _cover([tasks[child_id].span for child_id in children[parent.id]])
                cover = _cover([spans[child_id] for child_id in children[parent.id] if spans[child_id].start])
                is_exact = before == parent.span
                wanted = Span(max(now.start, cover.start) if is_exact else now.start, max(now.end, cover.end))
                if wanted != now:
                    move(parent.id, wanted, "children", task_id)

    # Work items above are only adjusted along with others, not on every single change below them
    if all(change.reason == "children" for change in plan.changes.values()):
        plan.changes = {}
    final = {
        task_id: updates.get(task_id) or (plan.changes[task_id].span if task_id in plan.changes else task.span)
        for task_id, task in tasks.items()
    }
    touched = updates.keys() | plan.changes.keys()
    plan.conflicts = [
        link
        for link in links_used
        if (link.source_id in touched or link.target_id in touched)
        and not tasks[link.source_id].is_closed
        and not tasks[link.target_id].is_closed
        and has_date_conflict(link.relation_type, final[link.source_id], final[link.target_id])
    ]
    return plan
