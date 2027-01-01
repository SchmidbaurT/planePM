# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""What the weekly meeting is about: every project with its problems, what has changed since the last time, what comes
next and what was decided.

The traffic lights and what is overdue, blocked or too early come from the project overview, so that both never say
something different.
"""

from collections import defaultdict
from datetime import timedelta

from django.db.models import Max, Min, Q
from django.utils import timezone

from plane.db.models import Issue, IssueAssignee, IssueRelation, Project, ProjectMember, ProjectMilestone
from plane.schmidbaur.external import waiting_for_return
from plane.schmidbaur.models import Meeting, MeetingDecision, MeetingProject, MeetingTopic, Phase
from plane.utils.customer_plan import get_changes
from plane.utils.portfolio import build_portfolio, visible_issues, visible_projects
from plane.utils.progress import phase_progress, project_progress, total_percent
from plane.utils.scheduling import FINISH_TO_START

CLOSED = ("completed", "cancelled")
# How far the preparation looks ahead
DAYS_AHEAD = 14
LEVELS = {"red": 0, "yellow": 1, "green": 2, None: 3, "done": 4}


def _day(value):
    return value.isoformat() if value else None


def get_name(user):
    return f"{user.first_name} {user.last_name}".strip() or user.display_name


def get_joined_projects(workspace, user):
    """Only members of a project see its tasks, and without them there is nothing to talk about."""
    joined = ProjectMember.objects.filter(workspace=workspace, member=user, is_active=True).values("project_id")
    return visible_projects(workspace, user).filter(pk__in=joined)


def read_states(workspace, project_ids):
    """The dates and the progress of projects as they are now, whoever asks."""
    counted = Issue.objects.filter(project_id__in=project_ids)
    progress, progress_of_phases = project_progress(counted), phase_progress(counted)
    states = {
        str(project_id): {
            "progress": total_percent([progress[project_id]]) if project_id in progress else None,
            "phases": [],
            "milestones": [],
        }
        for project_id in project_ids
    }
    periods = {
        (row["project_id"], row["extension__phase_id"]): row
        for row in Issue.issue_objects.filter(project_id__in=project_ids, extension__phase__isnull=False)
        .exclude(state__group="cancelled")
        .order_by()
        .values("project_id", "extension__phase_id")
        .annotate(first=Min("start_date"), first_end=Min("target_date"), last=Max("target_date"))
    }
    for phase in Phase.objects.filter(workspace=workspace).order_by("sort_order", "name"):
        for project_id in project_ids:
            row = periods.get((project_id, phase.id))
            if not row:
                continue
            days = [day for day in (row["first"], row["first_end"]) if day]
            part = progress_of_phases.get((project_id, phase.id))
            states[str(project_id)]["phases"].append(
                {
                    "id": str(phase.id),
                    "name": phase.name,
                    "start": _day(min(days, default=None)),
                    "end": _day(row["last"]),
                    "progress": total_percent([part]) if part else None,
                }
            )
    for row in (
        ProjectMilestone.objects.filter(project_id__in=project_ids)
        .order_by("target_date", "name", "id")
        .values("id", "project_id", "name", "target_date", "completed_at", "extension__end_date")
    ):
        states[str(row["project_id"])]["milestones"].append(
            {
                "id": str(row["id"]),
                "name": row["name"],
                "date": _day(row["target_date"]),
                "end_date": _day(row["extension__end_date"]),
                "is_reached": row["completed_at"] is not None,
            }
        )
    return states


def compare(before, now):
    """What is worth a word since the last meeting: moved dates of milestones and ends of phases, and the progress."""
    if before is None:
        return {"is_new": True, "dates": [], "reached": [], "progress_before": None, "level_before": None}
    known = {item["id"]: item for item in before["milestones"]}
    phases = {item["id"] for item in before["phases"]} & {item["id"] for item in now["phases"]}
    # That a phase begins earlier or has got its first task is no news by itself
    dates = [
        *get_changes({**before, "phases": []}, {**now, "phases": []}),
        *(
            change
            for change in get_changes(
                {"phases": [item for item in before["phases"] if item["id"] in phases], "milestones": []},
                {"phases": [item for item in now["phases"] if item["id"] in phases], "milestones": []},
            )
            if change["kind"] == "end"
        ),
    ]
    return {
        "is_new": False,
        "dates": dates,
        "reached": [
            item["name"]
            for item in now["milestones"]
            if item["is_reached"] and not known.get(item["id"], item)["is_reached"]
        ],
        "progress_before": before["progress"],
        "level_before": before.get("level"),
    }


def _get_people(issue_ids):
    people = defaultdict(list)
    for assignment in IssueAssignee.objects.filter(issue_id__in=issue_ids).select_related("assignee"):
        people[assignment.issue_id].append(get_name(assignment.assignee))
    return people


def _read_open_tasks(workspace, user, project_ids):
    """The open tasks without parts of their own, because those say more than what they belong to."""
    fields = ("id", "parent_id", "project_id", "name", "start_date", "target_date", "extension__phase_id")
    external = ("extension__execution", "extension__supplier", "extension__returns_on")
    more = ("meeting_decision__meeting_id",)
    rows = list(
        visible_issues(workspace, user)
        .filter(project_id__in=project_ids)
        .filter(Q(state__isnull=True) | ~Q(state__group__in=(*CLOSED, "triage")))
        .order_by("start_date", "target_date", "sequence_id")
        .values(*fields, *external, *more)
    )
    parents = {row["parent_id"] for row in rows}
    return [row for row in rows if row["id"] not in parents]


def _describe_task(task, people, today, kind, day=None, **more):
    return {
        "kind": kind,
        "issue_id": str(task["id"]),
        "name": task["name"],
        "phase_id": str(task["extension__phase_id"]) if task["extension__phase_id"] else None,
        "people": people.get(task["id"], []),
        "date": _day(day),
        "days": (today - day).days if day else None,
        **more,
    }


def _get_milestone_problems(row, today):
    found = []
    for milestone in row["milestones"]:
        last_day = milestone["end_date"] or milestone["target_date"]
        item = {
            "milestone_id": milestone["id"],
            "name": milestone["name"],
            "milestone_kind": milestone["kind"],
            "date": _day(milestone["target_date"]),
            "days": (today - last_day).days,
            "people": [milestone["owner_name"]],
            "reason": milestone["reasons"][0] if milestone["reasons"] else None,
        }
        if milestone["state"] == "overdue":
            found.append({**item, "kind": "milestone_overdue", "is_red": True})
        elif milestone["state"] == "at_risk":
            found.append({**item, "kind": "milestone_at_risk", "is_red": milestone["kind"] == "delivery"})
        buffer = milestone["buffer"]
        # Said before nothing is left, as long as there is time to do something
        if milestone["state"] == "open" and buffer and buffer["used"] and buffer["used"] * 2 > buffer["days"]:
            found.append({**item, "kind": "buffer", "is_red": False, "buffer": buffer})
    return found


def _get_problems(row, tasks, people, waiting, today):
    """Everything that has to be talked about, the most urgent first."""
    problems = row["problems"]
    found = _get_milestone_problems(row, today)
    late = {
        task["id"]: min(day for day in (task["target_date"], task["extension__returns_on"]) if day and day < today)
        for task in tasks
        if task["extension__execution"] == "external"
        and any(day and day < today for day in (task["target_date"], task["extension__returns_on"]))
    }

    decided = {task["id"] for task in tasks if task["meeting_decision__meeting_id"]}

    def add(issue, kind, day=None, **more):
        found.append(_describe_task(issue, people, today, kind, day, is_red=False, **more))

    for issue in problems["tasks_blocked"]:
        add(issue, "task_blocked", issue["target_date"])
    for task in tasks:
        if task["id"] in late:
            add(task, "external_overdue", late[task["id"]], supplier=task["extension__supplier"])
    for issue in sorted(problems["tasks_overdue"], key=lambda issue: issue["target_date"]):
        if issue["id"] not in late:
            add(issue, "decision_overdue" if issue["id"] in decided else "task_overdue", issue["target_date"])
    for task in tasks:
        for follower in waiting.get(task["id"], ()):
            add(
                task,
                "external_too_late",
                task["extension__returns_on"],
                supplier=task["extension__supplier"],
                follower={"name": follower["name"], "date": _day(follower["start_date"])},
            )
    for issue in problems["tasks_conflict"]:
        source = problems["waits_for"][issue["id"]][0]
        add(
            issue,
            "task_conflict",
            issue["start_date"],
            waits_for={"name": source["name"], "date": _day(source["target_date"])},
        )
    return sorted(found, key=lambda item: not item["is_red"])


def _get_gaps(row, tasks, people, today):
    """What is missing in the plan, so that nobody finds out too late. Only what matters for the next two weeks."""
    soon = today + timedelta(days=DAYS_AHEAD)
    nobody = [
        task
        for task in tasks
        if task["start_date"]
        and task["start_date"] <= soon
        and not people.get(task["id"])
        # Who does it is known there
        and not task["extension__supplier"]
    ]
    return {
        "without_people": [_describe_task(task, people, today, "gap", task["start_date"]) for task in nobody],
        "without_dates": [
            _describe_task(task, people, today, "gap")
            for task in tasks
            if not task["target_date"] and not task["start_date"]
        ],
        "is_delivery_missing": bool(tasks) and not any(item["kind"] == "delivery" for item in row["milestones"]),
    }


def _get_upcoming(row, tasks, people, today):
    soon = today + timedelta(days=DAYS_AHEAD)

    def is_soon(day):
        return day is not None and today <= day <= soon

    found = [
        {
            "kind": "milestone",
            "milestone_id": milestone["id"],
            "name": milestone["name"],
            "milestone_kind": milestone["kind"],
            "date": _day(milestone["target_date"]),
            "end_date": _day(milestone["end_date"]),
            "people": [],
        }
        for milestone in row["milestones"]
        if milestone["state"] != "reached" and is_soon(milestone["target_date"])
    ]
    for task in tasks:
        # Decisions have a list of their own
        if is_soon(task["start_date"]) and not task["meeting_decision__meeting_id"]:
            item = _describe_task(task, people, today, "task_starts", task["start_date"])
            found.append({**item, "end_date": _day(task["target_date"])})
        if is_soon(task["extension__returns_on"]):
            item = _describe_task(task, people, today, "external_returns", task["extension__returns_on"])
            found.append({**item, "supplier": task["extension__supplier"]})
    return sorted(found, key=lambda item: item["date"])


def _read_decisions(workspace, user, project_ids, last, meeting, today):
    """Those that are still open, and those that were done since the last meeting or decided in this one."""
    since = last.closed_at if last else None
    is_open = Q(issue__state__isnull=True) | ~Q(issue__state__group__in=CLOSED)
    is_news = Q(meeting=meeting) if meeting else Q(pk__in=[])
    if since:
        is_news |= Q(issue__completed_at__gt=since)
    rows = (
        MeetingDecision.objects.filter(issue__in=visible_issues(workspace, user).filter(project_id__in=project_ids))
        .filter(is_open | is_news)
        .exclude(issue__state__group="cancelled")
        .select_related("issue__state", "meeting")
        .order_by("issue__target_date", "created_at")
    )
    people = _get_people([row.issue_id for row in rows])
    found = defaultdict(list)
    for row in rows:
        issue = row.issue
        is_done = bool(issue.state and issue.state.group == "completed")
        found[issue.project_id].append(
            {
                "issue_id": str(issue.id),
                "name": issue.name,
                "people": people.get(issue.id, []),
                "date": _day(issue.target_date),
                "is_done": is_done,
                "is_overdue": not is_done and issue.target_date is not None and issue.target_date < today,
                "is_new": meeting is not None and row.meeting_id == meeting.id,
                "decided_on": _day(row.meeting.held_on),
            }
        )
    return found


def _read_portfolio(workspace, user, project_ids):
    rows, cursor = [], "0"
    while cursor is not None:
        page = build_portfolio(workspace, user, {"cursor": cursor}, with_problems=True)
        rows += [row for row in page["results"] if row["id"] in project_ids]
        cursor = page["next_cursor"]
    return rows


def describe_topic(topic):
    return {
        "id": str(topic.id),
        "project_id": str(topic.project_id) if topic.project_id else None,
        "text": topic.text,
        "created_by": str(topic.created_by_id) if topic.created_by_id else None,
        "created_by_name": topic.created_by_name,
        "created_at": topic.created_at.isoformat(),
        "is_done": topic.done_in_id is not None,
    }


def read_meeting(workspace, user):
    """All a meeting needs, for the projects someone belongs to. The most critical one comes first."""
    today = timezone.localdate()
    projects = {
        project.id: project
        for project in get_joined_projects(workspace, user).select_related("project_lead", "extension__customer")
    }
    last = Meeting.objects.filter(workspace=workspace, closed_at__isnull=False).first()
    meeting = Meeting.objects.filter(workspace=workspace, closed_at__isnull=True).first()
    rows = _read_portfolio(workspace, user, projects)
    states = read_states(workspace, list(projects))
    phase_names = {phase.id: phase.name for phase in Phase.objects.filter(workspace=workspace)}
    notes = {item.project_id: item for item in MeetingProject.objects.filter(meeting=meeting)} if meeting else {}

    tasks_of = defaultdict(list)
    tasks = _read_open_tasks(workspace, user, list(projects))
    for task in tasks:
        tasks_of[task["project_id"]].append(task)
    people = _get_people([task["id"] for task in tasks])
    visible = visible_issues(workspace, user)
    followed = set(
        IssueRelation.objects.filter(
            issue_id__in=[task["id"] for task in tasks if task["extension__returns_on"]], relation_type=FINISH_TO_START
        ).values_list("issue_id", flat=True)
    )
    returns_on = {task["id"]: task["extension__returns_on"] for task in tasks}
    waiting = {
        issue.id: waiting_for_return(issue, returns_on[issue.id], visible, today)
        for issue in Issue.issue_objects.filter(pk__in=followed)
    }

    finished = defaultdict(list)
    if last:
        for issue in (
            visible.filter(project_id__in=projects, state__group="completed", completed_at__gt=last.closed_at)
            .order_by("completed_at")
            .values("project_id", "name")
        ):
            finished[issue["project_id"]].append(issue["name"])
    decisions = _read_decisions(workspace, user, list(projects), last, meeting, today)
    topics = defaultdict(list)
    for topic in MeetingTopic.objects.filter(workspace=workspace).filter(
        Q(project__isnull=True) | Q(project_id__in=projects),
        Q(done_in__isnull=True) | (Q(done_in=meeting) if meeting else Q(pk__in=[])),
    ):
        topics[topic.project_id].append(describe_topic(topic))

    result = []
    for row in rows:
        project, own, state = projects[row["id"]], tasks_of[row["id"]], states[str(row["id"])]
        if row["health"]["level"] is None and not own and not topics[row["id"]]:
            # Nothing is planned there
            continue
        note = notes.get(row["id"])
        before = last.snapshot.get(str(row["id"])) if last else None
        extension = getattr(project, "extension", None)
        result.append(
            {
                "id": str(row["id"]),
                "name": row["name"],
                "identifier": row["identifier"],
                # As text, because the minutes have to stay readable when something is renamed or gone
                "customer_name": extension.customer.name if extension and extension.customer else "",
                "project_number": (extension and (extension.number_switchgear or extension.number_systems)) or "",
                "phase_name": phase_names.get(row["current_phase_id"], ""),
                "lead_id": str(project.project_lead_id) if project.project_lead_id else None,
                "lead_name": get_name(project.project_lead) if project.project_lead else "",
                "health": row["health"],
                "progress": row["progress"],
                "current_phase_id": str(row["current_phase_id"]) if row["current_phase_id"] else None,
                "delivery": row["next_delivery"]
                and {
                    "id": row["next_delivery"]["id"],
                    "name": row["next_delivery"]["name"],
                    "date": _day(row["next_delivery"]["target_date"]),
                    "buffer": row["next_delivery"]["buffer"],
                },
                "changes": {**compare(before, state), "finished": finished[row["id"]]} if last else None,
                "problems": _get_problems(row, own, people, waiting, today),
                "gaps": _get_gaps(row, own, people, today),
                "upcoming": _get_upcoming(row, own, people, today),
                "decisions": decisions[row["id"]],
                "topics": topics[row["id"]],
                "note": note.note if note else "",
                "note_by": note.updated_by_name if note else "",
                "is_discussed": bool(note and note.is_discussed),
            }
        )
    result.sort(
        key=lambda item: (
            LEVELS[item["health"]["level"]],
            -sum(problem["is_red"] for problem in item["problems"]),
            -len(item["problems"]),
            item["name"],
        )
    )
    return {
        "number": meeting.number if meeting else last.number + 1 if last else 1,
        "participants": meeting.participants if meeting else "",
        "today": _day(today),
        "last": last and describe_meeting(last),
        "projects": result,
        "topics": topics[None],
        # Someone else has to tell about these
        "other_project_count": visible_projects(workspace, user).exclude(pk__in=projects).count(),
    }


def describe_meeting(meeting):
    return {
        "id": str(meeting.id),
        "number": meeting.number,
        "held_on": _day(meeting.held_on),
        "closed_at": meeting.closed_at.isoformat(),
        "closed_by_name": meeting.closed_by_name,
        "participants": meeting.participants,
    }


def get_snapshot(workspace, content):
    """Of all projects, also of those the one who closes the meeting does not belong to."""
    projects = Project.objects.filter(workspace=workspace, archived_at__isnull=True).order_by("id")
    states = read_states(workspace, list(projects.values_list("id", flat=True)))
    for project in content["projects"]:
        states[project["id"]]["level"] = project["health"]["level"]
    return states
