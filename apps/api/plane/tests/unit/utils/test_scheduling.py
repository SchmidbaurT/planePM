# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date

import pytest

from plane.utils.scheduling import (
    FINISH_TO_FINISH,
    FINISH_TO_START,
    START_TO_START,
    Link,
    Span,
    Task,
    add_workdays,
    count_workdays,
    get_used_buffer,
    has_date_conflict,
    plan_changes,
    subtract_workdays,
)

pytestmark = pytest.mark.unit


def day(number):
    """Days of March 2027, the 1st is a Monday."""
    return date(2027, 3, number)


def span(start, end):
    return Span(start and day(start), end and day(end))


def make(**tasks):
    result = {}
    for name, values in tasks.items():
        start, end, *rest = values
        result[name] = Task(name, span(start, end), **(rest[0] if rest else {}))
    return result


def moved(plan):
    return {name: (change.span.start, change.span.end) for name, change in plan.changes.items()}


def dates(start, end):
    return (start and day(start), end and day(end))


def test_workdays():
    assert count_workdays(day(1), day(5)) == 5
    assert count_workdays(day(1), day(7)) == 5
    assert count_workdays(day(4), day(9)) == 4
    assert count_workdays(day(6), day(7)) == 1
    assert add_workdays(day(5), 1) == day(8)
    assert add_workdays(day(6), 0) == day(6)


def test_workdays_with_days_off():
    off = frozenset({day(3), day(6), day(8)})
    assert count_workdays(day(1), day(5), off) == 4
    # A holiday on a weekend takes nothing away
    assert count_workdays(day(1), day(7), off) == 4
    assert count_workdays(day(3), day(3), off) == 1
    assert add_workdays(day(5), 1, off) == day(9)


def test_days_off_are_skipped_and_the_length_stays():
    tasks = make(a=(1, 2), b=(3, 5), child=(3, 4, {"parent_id": "b"}))
    links = [Link(FINISH_TO_START, "a", "b")]
    plan = plan_changes(tasks, links, {"a": span(1, 4)}, frozenset({day(5), day(9)}))
    # Two working days as before, because the Friday was a day off already
    assert moved(plan)["b"] == dates(8, 10)
    assert moved(plan)["child"] == dates(8, 10)


@pytest.mark.parametrize(
    "relation, source, target, expected",
    [
        (FINISH_TO_START, (1, 3), (4, 5), False),
        # The same day counts, both would be worked on at once
        (FINISH_TO_START, (1, 3), (3, 5), True),
        (FINISH_TO_START, (1, 3), (2, 5), True),
        (FINISH_TO_START, (1, None), (1, 5), False),
        ("blocked_by", (1, 3), (2, 5), True),
        (START_TO_START, (3, 5), (3, 4), False),
        (START_TO_START, (3, 5), (2, 9), True),
        (FINISH_TO_FINISH, (1, 5), (1, 5), False),
        (FINISH_TO_FINISH, (1, 5), (1, 4), True),
        ("relates_to", (1, 5), (1, 4), False),
    ],
)
def test_conflict_rules(relation, source, target, expected):
    assert has_date_conflict(relation, span(*source), span(*target)) is expected


def test_chain_moves_over_weekends_and_keeps_its_length():
    tasks = make(a=(1, 2), b=(3, 4), c=(5, 5), d=(8, 10))
    links = [Link(FINISH_TO_START, *pair) for pair in (("a", "b"), ("b", "c"), ("c", "d"))]
    plan = plan_changes(tasks, links, {"a": span(3, 4)})
    # b takes Friday and Monday, c Tuesday, d Wednesday to Friday
    assert moved(plan) == {"b": dates(5, 8), "c": dates(9, 9), "d": dates(10, 12)}
    assert plan.changes["d"].because_id == "c"
    assert plan.conflicts == []


def test_gaps_are_used_up_first():
    tasks = make(a=(1, 2), b=(8, 9))
    assert moved(plan_changes(tasks, [Link(FINISH_TO_START, "a", "b")], {"a": span(4, 5)})) == {}


def test_nothing_moves_to_earlier_dates():
    tasks = make(a=(8, 9), b=(10, 11))
    assert moved(plan_changes(tasks, [Link(FINISH_TO_START, "a", "b")], {"a": span(1, 2)})) == {}


def test_the_latest_predecessor_decides():
    tasks = make(a=(1, 2), b=(1, 4), c=(5, 5))
    links = [Link(FINISH_TO_START, "a", "c"), Link(FINISH_TO_START, "b", "c")]
    assert moved(plan_changes(tasks, links, {"a": span(1, 8)})) == {"c": dates(9, 9)}
    assert moved(plan_changes(tasks, links, {"a": span(1, 3)})) == {}


def test_branches_that_meet_again():
    tasks = make(a=(1, 1), b=(2, 2), c=(2, 5), d=(8, 8))
    links = [Link(FINISH_TO_START, *pair) for pair in (("a", "b"), ("a", "c"), ("b", "d"), ("c", "d"))]
    plan = plan_changes(tasks, links, {"a": span(1, 3)})
    assert moved(plan) == {"b": dates(4, 4), "c": dates(4, 9), "d": dates(10, 10)}


def test_start_to_start_and_finish_to_finish():
    tasks = make(a=(1, 5), b=(1, 2), c=(3, 5))
    links = [Link(START_TO_START, "a", "b"), Link(FINISH_TO_FINISH, "a", "c")]
    assert moved(plan_changes(tasks, links, {"a": span(3, 9)})) == {"b": dates(3, 4), "c": dates(5, 9)}


def test_work_items_with_one_date():
    tasks = make(a=(1, 2), b=(3, None), c=(None, 3))
    links = [Link(FINISH_TO_START, "a", "b"), Link(FINISH_TO_START, "a", "c"), Link(FINISH_TO_FINISH, "a", "c")]
    assert moved(plan_changes(tasks, links, {"a": span(1, 4)})) == {"b": dates(5, None), "c": dates(None, 4)}


def test_closed_and_fixed_work_items_stay():
    tasks = make(a=(1, 2), b=(3, 4, {"is_closed": True}), c=(3, 4, {"is_fixed": True}), d=(5, 5))
    links = [Link(FINISH_TO_START, *pair) for pair in (("a", "b"), ("a", "c"), ("b", "d"))]
    plan = plan_changes(tasks, links, {"a": span(1, 8)})
    assert moved(plan) == {}
    # The one that cannot be moved is reported, the one that is done is not
    assert plan.conflicts == [Link(FINISH_TO_START, "a", "c")]


def test_own_conflict_is_reported():
    tasks = make(a=(1, 2), b=(3, 4))
    plan = plan_changes(tasks, [Link(FINISH_TO_START, "a", "b")], {"b": span(1, 2)})
    assert moved(plan) == {}
    assert plan.conflicts == [Link(FINISH_TO_START, "a", "b")]


def test_circles_end_with_a_hint():
    tasks = make(a=(1, 1), b=(2, 2), c=(3, 3))
    links = [Link(FINISH_TO_START, *pair) for pair in (("a", "b"), ("b", "c"), ("c", "b"))]
    plan = plan_changes(tasks, links, {"a": span(2, 2)})
    assert plan.is_circular
    assert plan.changes == {}


def test_children_move_along_and_the_parent_goes_on_covering_them():
    below = {"parent_id": "painting"}
    tasks = make(
        welding=(1, 2),
        painting=(3, 5),
        blasting=(3, 3, below),
        coating=(4, 5, below),
        assembly=(8, 9),
    )
    links = [Link(FINISH_TO_START, "welding", "painting"), Link(FINISH_TO_START, "painting", "assembly")]
    plan = plan_changes(tasks, links, {"welding": span(1, 3)})
    assert moved(plan) == {
        "painting": dates(4, 8),
        "blasting": dates(4, 4),
        "coating": dates(5, 8),
        "assembly": dates(9, 10),
    }
    assert plan.changes["blasting"].reason == "parent"


def test_a_chain_below_moves_the_parent_and_what_follows_it():
    below = {"parent_id": "painting"}
    tasks = make(painting=(1, 3), blasting=(1, 1, below), coating=(2, 3, below), assembly=(4, 5))
    links = [Link(FINISH_TO_START, "blasting", "coating"), Link(FINISH_TO_START, "painting", "assembly")]
    plan = plan_changes(tasks, links, {"blasting": span(1, 3)})
    assert moved(plan) == {"coating": dates(4, 5), "painting": dates(1, 5), "assembly": dates(8, 9)}
    assert plan.changes["painting"].reason == "children"


def test_a_parent_alone_is_no_reason_to_ask():
    tasks = make(painting=(1, 3), coating=(1, 3, {"parent_id": "painting"}))
    assert moved(plan_changes(tasks, [], {"coating": span(2, 4)})) == {}


def test_relation_to_the_own_parent_is_ignored():
    tasks = make(painting=(1, 3), coating=(1, 3, {"parent_id": "painting"}))
    plan = plan_changes(tasks, [Link(FINISH_TO_START, "painting", "coating")], {"painting": span(1, 9)})
    assert not plan.changes and not plan.conflicts and not plan.is_circular


def test_moving_a_parent_does_not_pull_down_what_is_done():
    below = {"parent_id": "painting"}
    tasks = make(painting=(1, 5), blasting=(1, 2, {**below, "is_closed": True}), coating=(3, 5, below))
    assert moved(plan_changes(tasks, [], {"painting": span(2, 8)})) == {"coating": dates(4, 8)}


class TestBuffers:
    @pytest.mark.parametrize(
        ("relation_type", "target", "expected"),
        [
            # Ends on Tuesday the 2nd, two working days pass, so Friday is the first day
            (FINISH_TO_START, span(4, 5), dates(5, 8)),
            (FINISH_TO_START, span(5, 5), None),
            (START_TO_START, span(2, 3), dates(3, 4)),
            (START_TO_START, span(3, 3), None),
            (FINISH_TO_FINISH, span(2, 3), dates(3, 4)),
            (FINISH_TO_FINISH, span(2, 4), None),
        ],
    )
    def test_successor_keeps_the_distance(self, relation_type, target, expected):
        tasks = make(a=(1, 1), b=(1, 1))
        tasks["b"] = Task("b", target)
        link = Link(relation_type, "a", "b", 2)
        plan = plan_changes(tasks, [link], {"a": span(1, 2)})
        assert moved(plan) == ({"b": expected} if expected else {})

    def test_the_buffer_is_counted_in_working_days(self):
        tasks = make(a=(3, 4), b=(8, 9))
        # Friday is a holiday, so the two days are Monday and Tuesday
        plan = plan_changes(tasks, [Link(FINISH_TO_START, "a", "b", 2)], {"a": span(3, 4)}, frozenset({day(5)}))
        assert moved(plan) == {"b": dates(10, 11)}

    def test_what_cannot_move_is_a_conflict(self):
        tasks = make(a=(1, 1), b=(3, 4, {"is_fixed": True}))
        link = Link(FINISH_TO_START, "a", "b", 2)
        assert plan_changes(tasks, [link], {"a": span(1, 1)}).conflicts == [link]
        assert plan_changes(tasks, [Link(FINISH_TO_START, "a", "b", 1)], {"a": span(1, 1)}).conflicts == []

    @pytest.mark.parametrize(
        ("end", "used"), [(None, 0), (day(4), 0), (day(5), 1), (day(7), 1), (day(8), 2), (day(11), 5), (day(20), 5)]
    )
    def test_use_of_the_days_before_a_delivery(self, end, used):
        # Delivery on Friday the 12th with five days: from the 5th to the 11th
        assert get_used_buffer(day(12), 5, end) == used

    def test_the_turn_of_the_year(self):
        off = frozenset({date(2026, 12, 25), date(2027, 1, 1), date(2027, 1, 6)})
        assert subtract_workdays(date(2027, 1, 8), 5, off) == date(2026, 12, 30)
        assert get_used_buffer(date(2027, 1, 8), 5, date(2027, 1, 4), off) == 3
