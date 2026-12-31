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


# Public holidays and the like, apart from weekends. See work_calendar.py
NO_DAYS_OFF: frozenset[date] = frozenset()


def is_workday(day: date, days_off=NO_DAYS_OFF) -> bool:
    return day.weekday() < 5 and day not in days_off


def next_workday(day: date, days_off=NO_DAYS_OFF) -> date:
    """The day itself, or the next one on which there is work."""
    while not is_workday(day, days_off):
        day += ONE_DAY
    return day


def add_workdays(day: date, count: int, days_off=NO_DAYS_OFF) -> date:
    while count > 0:
        day = next_workday(day + ONE_DAY, days_off)
        count -= 1
    return day


def count_workdays(start: date, end: date, days_off=NO_DAYS_OFF) -> int:
    """Working days from start to end, both included. Something that only takes a weekend counts as one."""
    days = (end - start).days + 1
    weeks, rest = divmod(days, 7)
    extra = sum((start + timedelta(days=offset)).weekday() < 5 for offset in range(rest))
    free = sum(start <= day <= end and day.weekday() < 5 for day in days_off)
    return max(1, weeks * 5 + extra - free)


def with_children(ids, parents) -> set:
    """The work items and everything below them. parents has the parent of each one that counts."""
    children = defaultdict(list)
    for issue_id, parent_id in parents.items():
        children[parent_id].append(issue_id)
    found, waiting = set(), list(ids)
    while waiting:
        current = waiting.pop()
        if current in parents and current not in found:
            found.add(current)
            waiting.extend(children[current])
    return found


def subtract_workdays(day: date, count: int, days_off=NO_DAYS_OFF) -> date:
    while count > 0:
        day -= ONE_DAY
        if is_workday(day, days_off):
            count -= 1
    return day


def get_used_buffer(due: date, days: int, end: date | None, days_off=NO_DAYS_OFF) -> int:
    """How many of the working days kept free before a date are taken by work that lasts until end."""
    first = subtract_workdays(due, days, days_off)
    if end is None or end < first:
        return 0
    if end >= due:
        return days
    return sum(is_workday(first + timedelta(days=offset), days_off) for offset in range((end - first).days + 1))


def with_buffer(source, days: int, days_off=NO_DAYS_OFF):
    """The predecessor as its successor sees it: over only when the buffer after it has passed as well."""
    if not days:
        return source
    return Span(*(day and add_workdays(day, days, days_off) for day in (source.start, source.end)))


def has_date_conflict(relation_type, source, target) -> bool:
    """Whether the dates contradict the relation. The one rule for lines, warnings and moving.

    A successor starts on the day after its predecessor ends at the earliest. Where there is a buffer between the two,
    source has to come from with_buffer.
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
    # Working days that have to pass in between
    buffer: int = 0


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


def _after(relation_type, source: Span, target: Span, days_off) -> Span:
    """The first dates of the target that fit the relation."""
    if relation_type == FINISH_TO_FINISH:
        if target.start is None:
            return Span(None, next_workday(source.end, days_off))
        length = count_workdays(target.start, target.end, days_off)
        start = next_workday(target.start, days_off)
        while add_workdays(start, length - 1, days_off) < source.end:
            start = add_workdays(start, 1, days_off)
        return Span(start, add_workdays(start, length - 1, days_off))
    start = next_workday(source.end + ONE_DAY if relation_type == FINISH_TO_START else source.start, days_off)
    if target.end is None:
        return Span(start, None)
    return Span(start, add_workdays(start, count_workdays(target.start, target.end, days_off) - 1, days_off))


def _shifted(span: Span, days: int, days_off) -> Span:
    start = add_workdays(span.start, days, days_off)
    return Span(start, add_workdays(start, count_workdays(span.start, span.end, days_off) - 1, days_off))


def _cover(spans) -> Span:
    return Span(min(span.start for span in spans), max(span.end for span in spans))


def plan_changes(
    tasks: dict[UUID, Task], links: list[Link], updates: dict[UUID, Span], days_off: frozenset[date] = NO_DAYS_OFF
) -> Plan:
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
                source = with_buffer(span, link.buffer, days_off)
                if has_date_conflict(link.relation_type, source, spans[target.id]):
                    move(target.id, _after(link.relation_type, source, spans[target.id], days_off), "relation", task_id)

        old = task.span
        is_later = bool(old.start and old.end and span.start and span.end) and (
            span.start > old.start and span.end > old.end
        )
        # What a work item is made of moves along with it
        if is_later and reason != "children":
            days = count_workdays(old.start, span.start, days_off) - (1 if is_workday(old.start, days_off) else 0)
            for child_id in children[task_id]:
                child = tasks[child_id]
                if child.is_closed or child.is_fixed or child_id in updates:
                    continue
                moved = _shifted(child.span, days, days_off)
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
        and has_date_conflict(
            link.relation_type, with_buffer(final[link.source_id], link.buffer, days_off), final[link.target_id]
        )
    ]
    return plan
