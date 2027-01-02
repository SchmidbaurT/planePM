# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The minutes of a meeting as a PDF, and before it the same as a handout. For us only, it has names and problems."""

from datetime import date
from zoneinfo import ZoneInfo

from django.utils import timezone

from plane.utils.customer_plan import DEFAULT_TIMEZONE
from plane.utils.live_pdf import request_pdf

PROBLEM = ("kind", "name", "people", "date", "days", "is_red", "supplier", "follower", "waits_for", "buffer", "reason")


def get_meeting_file_name(content):
    meeting = content.get("meeting")
    day = date.fromisoformat(meeting["held_on"] if meeting else content["today"])
    year, week, _ = day.isocalendar()
    return f"{'Besprechungsprotokoll' if meeting else 'Besprechungsunterlage'}_{year}-KW{week:02d}.pdf"


def _pick(item, *fields):
    return {field: item.get(field) for field in fields}


def _describe_problem(problem):
    described = _pick(problem, *PROBLEM)
    if problem.get("buffer"):
        described["buffer"] = _pick(problem["buffer"], "days", "used")
    reason = problem.get("reason")
    if reason:
        described["reason"] = {
            "kind": reason["kind"],
            "name": reason["issue"]["name"],
            "days": reason.get("days"),
            "waits_for": reason["waits_for"]["name"] if reason.get("waits_for") else None,
        }
    return described


def _describe_project(project):
    delivery, changes, gaps = project["delivery"], project["changes"], project["gaps"]
    return {
        **_pick(project, "name", "customer_name", "project_number", "phase_name", "lead_name", "progress"),
        "level": project["health"]["level"],
        "delivery": delivery
        and {"date": delivery["date"], "buffer": delivery["buffer"] and _pick(delivery["buffer"], "days", "used")},
        "changes": changes and _pick(changes, "is_new", "dates", "reached", "finished", "progress_before"),
        "problems": [_describe_problem(problem) for problem in project["problems"]],
        "gaps": {
            "without_people": [item["name"] for item in gaps["without_people"]],
            "without_dates": [item["name"] for item in gaps["without_dates"]],
            "is_delivery_missing": gaps["is_delivery_missing"],
        },
        "upcoming": [
            _pick(item, "kind", "name", "date", "end_date", "people", "supplier") for item in project["upcoming"]
        ],
        "decisions": [
            _pick(item, "name", "people", "date", "is_done", "is_overdue", "is_new") for item in project["decisions"]
        ],
        "topics": [_pick(item, "text", "created_by_name", "is_done") for item in project["topics"]],
        "note": project["note"],
        "is_discussed": project["is_discussed"],
    }


def create_meeting_pdf(content, user):
    zone = user.user_timezone if user.user_timezone not in ("", "UTC") else DEFAULT_TIMEZONE
    moment = timezone.now().astimezone(ZoneInfo(zone))
    meeting = content.get("meeting")
    return request_pdf(
        "meeting-pdf",
        {
            "is_minutes": meeting is not None,
            "number": meeting["number"] if meeting else content["number"],
            "date": meeting["held_on"] if meeting else content["today"],
            "last_date": content["last"] and content["last"]["held_on"],
            "participants": content["participants"],
            "closed_by_name": meeting["closed_by_name"] if meeting else "",
            "created": {"date": moment.date().isoformat(), "time": moment.strftime("%H:%M")},
            "topics": [_pick(item, "text", "created_by_name", "is_done") for item in content["topics"]],
            "projects": [_describe_project(project) for project in content["projects"]],
        },
    )
