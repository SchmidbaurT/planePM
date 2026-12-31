# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Numbers like 1, 1.1 and 1.2.1 that say where a work item stands in its project.

They follow from the parents, the phases and the order of the work items, and are worked out when they are
needed instead of being saved. That way there are never gaps, and nothing has to be renumbered when several
people change a project at once. The ID of a work item (ABC-123) stays what it is, only that is used in links.
"""

import re
from collections import defaultdict

from django.contrib.postgres.fields import ArrayField
from django.db.models import F, Func, IntegerField, UUIDField, Value

from plane.db.models import Issue

NUMBER = re.compile(r"\d+(\.\d+)*")


def outline_numbers(project_ids):
    """The number of every work item of these projects, by id and in the order of the numbers."""
    rows = list(
        Issue.issue_objects.filter(project_id__in=project_ids)
        .order_by("project_id", F("extension__phase__sort_order").asc(nulls_last=True), "sort_order", "sequence_id")
        .values_list("id", "parent_id", "project_id", "sort_order", "sequence_id")
    )
    project_of = {issue_id: project_id for issue_id, _, project_id, _, _ in rows}
    children = defaultdict(list)
    for issue_id, parent_id, project_id, sort_order, sequence_id in rows:
        # The parent can be archived or in another project
        is_below = project_of.get(parent_id) == project_id
        children[parent_id if is_below else project_id].append((sort_order, sequence_id, issue_id))
    numbers = {}

    def number(parent, prefix):
        below = children.get(parent, ())
        # Phases put the main tasks in order, below them only their own order counts
        for position, (_, _, issue_id) in enumerate(sorted(below, key=lambda row: row[:2]) if prefix else below, 1):
            numbers[issue_id] = f"{prefix}{position}"
            number(issue_id, f"{prefix}{position}.")

    for project_id in dict.fromkeys(project_of.values()):
        number(project_id, "")
    return numbers


def get_sequence_ids(query):
    """The numbers in a search that can be an ID. In 1.2 neither of them is one."""
    return [] if "." in query and NUMBER.fullmatch(query.strip()) else re.findall(r"\b\d+\b", query)


def find_by_number(query, issues):
    """The ids of the work items with exactly this number, None if the query is not one."""
    query = (query or "").strip()
    if len(query) > 40 or not NUMBER.fullmatch(query):
        return None
    projects = set(issues.order_by().values_list("project_id", flat=True).distinct())
    return [issue_id for issue_id, number in outline_numbers(projects).items() if number == query]


def with_outline_position(issues):
    projects = set(issues.order_by().values_list("project_id", flat=True).distinct())
    ids = Value(list(outline_numbers(projects)), output_field=ArrayField(UUIDField()))
    return issues.annotate(outline_position=Func(ids, F("pk"), function="array_position", output_field=IntegerField()))
