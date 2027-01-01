# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The schedule of a project as a customer gets it.

Everything in it is named here one by one. Notes, buffers, suppliers, people other than the project lead and warnings
are for us only, and none of them is read in this file.
"""

import re
from base64 import b64encode
from zoneinfo import ZoneInfo

import requests
from django.conf import settings
from django.db.models import Q

from plane.db.models import Issue, ProjectMilestone
from plane.schmidbaur.models import DocumentSettings, Phase, ProjectExtension, ProjectPhase
from plane.utils.outline_numbers import outline_numbers
from plane.utils.progress import phase_progress, project_progress, total_percent, with_own_fields

LANGUAGES = ("de", "en")
PAGE_SIZES = ("A3", "A4")
# Only the phases, with the main tasks, or with everything below them as well
DETAILS = ("phases", "tasks", "subtasks")
DEFAULT_OPTIONS = {
    "language": "de",
    "page_size": "A4",
    "detail": "phases",
    "shows_progress": True,
    "hidden_phases": [],
    "hidden_milestones": [],
}
DEFAULT_TIMEZONE = "Europe/Berlin"
TIMEZONE_NAMES = {"de": {"CET": "MEZ", "CEST": "MESZ"}}

# Names we have given ourselves. Whatever someone has typed in stays as it is.
ENGLISH = {
    "Projektplanung": "Project planning",
    "Konstruktion": "Design",
    "Arbeitsvorbereitung": "Work preparation",
    "Einkauf": "Purchasing",
    "Fertigung": "Production",
    "Lackieren": "Painting",
    "Endausbau": "Final assembly",
    "Qualitätssicherung": "Quality assurance",
    "Inbetriebnahme": "Commissioning",
    "Versand": "Shipping",
    "Liefertermin": "Delivery",
    "Lieferung": "Delivery",
    "Kundenbesuch": "Customer visit",
    "Werksabnahme": "Factory acceptance test",
    "Zeichnungsfreigabe": "Approval of drawings",
    "Auftragseingang": "Receipt of order",
    "Auftragsbestätigung": "Order confirmation",
}


class PlanUnavailable(Exception):
    """The service that creates the PDF does not answer or could not do it"""


def get_revision(number):
    """A, B, ... Z, AA, AB, ..."""
    letters = ""
    while number:
        number, rest = divmod(number - 1, 26)
        letters = chr(ord("A") + rest) + letters
    return letters


def get_timezone(project, user):
    """Plane gives every project UTC until someone chooses another one, and nobody here wants that in a document."""
    chosen = (project.timezone, user.user_timezone)
    return ZoneInfo(next((name for name in chosen if name and name != "UTC"), DEFAULT_TIMEZONE))


def get_document_id(project):
    extension = ProjectExtension.objects.filter(project=project).first()
    number = (extension and (extension.number_switchgear or extension.number_systems)) or project.identifier
    return f"TP-{re.sub(r'[^A-Za-z0-9._-]+', '-', number).strip('-.') or project.identifier}"


def get_file_name(document_id, language, revision=None):
    kind, draft = ("Schedule", "Draft") if language == "en" else ("Terminplan", "Entwurf")
    return f"{kind}_{document_id.removeprefix('TP-')}_{f'Rev-{revision}' if revision else draft}.pdf"


def _day(value):
    return value.isoformat() if value else None


def _read_tasks(project):
    """All tasks that count, in the order of their numbers, each in its phase or in that of what it belongs to"""
    numbers = outline_numbers([project.id])
    fields = ("id", "parent_id", "name", "start_date", "target_date", "state__group", "progress", "phase_id")
    issues = Issue.issue_objects.filter(project=project).filter(
        Q(state__isnull=True) | ~Q(state__group__in=("cancelled", "triage"))
    )
    found = {item["id"]: item for item in with_own_fields(issues).values(*fields)}
    # Parents come before what is below them
    tasks = [found[issue_id] for issue_id in numbers if issue_id in found]
    for task in tasks:
        parent = found.get(task["parent_id"])
        task["number"] = numbers[task["id"]]
        task["phase_id"] = task["phase_id"] or (parent and parent["phase_id"])
        is_done = task["state__group"] == "completed"
        is_running = task["state__group"] == "started" or task["progress"] > 0
        task["state"] = "done" if is_done else "running" if is_running else "planned"
    return tasks


def _set_levels(tasks, phase_names):
    """How deep each task is below its phase. Returns only those that are to be listed.

    Many phases have one task that holds all the others and is called like the phase. It would say the same twice.
    """
    found = {task["id"]: task for task in tasks}
    tops = {}
    for task in tasks:
        parent = found.get(task["parent_id"])
        task["parent"] = parent if parent and parent["phase_id"] == task["phase_id"] else None
        if task["parent"] is None:
            tops.setdefault(task["phase_id"], []).append(task)
    listed = []
    for task in tasks:
        is_same = (
            task["parent"] is None
            and len(tops[task["phase_id"]]) == 1
            and task["name"].strip().casefold() == phase_names.get(task["phase_id"], "").strip().casefold()
        )
        task["level"] = 0 if is_same else task["parent"]["level"] + 1 if task["parent"] else 1
        if not is_same:
            listed.append(task)
    return listed


def read_schedule(project):
    """The phases, tasks and milestones with their dates as they are now, before anything is left out."""
    tasks = _read_tasks(project)
    by_phase = {}
    for task in tasks:
        by_phase.setdefault(task["phase_id"], []).append(task)
    plans = {plan.phase_id: plan for plan in ProjectPhase.objects.filter(project=project)}
    # As on all other pages, what is archived counts for the progress
    counted = Issue.objects.filter(project=project)
    progress = phase_progress(counted)

    phases = []
    all_phases = list(Phase.objects.filter(workspace_id=project.workspace_id).order_by("sort_order", "name"))
    for phase in all_phases:
        plan, own = plans.get(phase.id), by_phase.get(phase.id, [])
        if plan and not plan.is_needed:
            continue
        # What was agreed only counts until there are tasks with dates
        days = [day for task in own for day in (task["start_date"], task["target_date"]) if day]
        start, end = (min(days), max(days)) if days else (plan.start_date, plan.end_date) if plan else (None, None)
        if not own and not start and not end:
            continue
        states = {task["state"] for task in own}
        part = progress.get((project.id, phase.id))
        phases.append(
            {
                "id": str(phase.id),
                "name": phase.name,
                "color": phase.color,
                "start": _day(start),
                "end": _day(end),
                "progress": total_percent([part]) if part else None,
                "state": "done" if states == {"done"} else "planned" if states <= {"planned"} else "running",
            }
        )
    milestones = [
        {
            "id": str(milestone.id),
            "name": milestone.name,
            "kind": extension.kind if extension else "standard",
            "date": _day(milestone.target_date),
            "end_date": _day(extension.end_date) if extension else None,
            "is_reached": milestone.completed_at is not None,
        }
        for milestone in ProjectMilestone.objects.filter(project=project)
        .select_related("extension")
        .order_by("target_date", "name", "id")
        for extension in [getattr(milestone, "extension", None)]
    ]
    whole = project_progress(counted).get(project.id)
    return {
        "progress": total_percent([whole]) if whole else None,
        "phases": phases,
        "tasks": [
            {
                "phase_id": str(task["phase_id"]) if task["phase_id"] else None,
                "number": task["number"],
                "name": task["name"],
                "level": task["level"],
                "start": _day(task["start_date"]),
                "end": _day(task["target_date"]),
                "progress": task["progress"],
                "state": task["state"],
            }
            for task in _set_levels(tasks, {phase.id: phase.name for phase in all_phases})
        ],
        "milestones": milestones,
    }


def apply_options(schedule, options):
    """Leaves out what was not chosen"""
    hidden = {*options["hidden_phases"], *options["hidden_milestones"]}
    phases = [item for item in schedule["phases"] if item["id"] not in hidden]
    shown = {item["id"] for item in phases}
    deepest = {"phases": 0, "tasks": 1, "subtasks": 99}[options["detail"]]
    return {
        **schedule,
        "phases": phases,
        "milestones": [item for item in schedule["milestones"] if item["id"] not in hidden],
        "tasks": [
            task
            for task in schedule["tasks"]
            if task["level"] <= deepest and (task["phase_id"] is None or task["phase_id"] in shown)
        ],
    }


def get_changes(before, after):
    """The dates of phases and milestones that are not the same as in the last one the customer has got"""
    changes = []

    def add(item, kind, old=None, new=None):
        changes.append({"name": item["name"], "kind": kind, "before": old, "after": new})

    for group, first, last in (("phases", "start", "end"), ("milestones", "date", "end_date")):
        known = {item["id"]: item for item in before[group]}
        for item in after[group]:
            old = known.pop(item["id"], None)
            if old is None:
                add(item, "added", new=item["end"] if group == "phases" else item["date"])
                continue
            has_moved = old[first] != item[first]
            if has_moved:
                add(item, "start" if group == "phases" else "date", old[first], item[first])
            # A milestone of several days has one date for the customer, its end is only worth a line on its own
            if old[last] != item[last] and not (has_moved and group == "milestones"):
                add(item, "end", old[last], item[last])
        for item in known.values():
            add(item, "removed")
    return changes


def get_company_line(workspace_id):
    return (
        DocumentSettings.objects.filter(workspace_id=workspace_id).values_list("company_line", flat=True).first() or ""
    )


def get_project_data(project, schedule, moment):
    """What the first page says about the project, and who the customer is"""
    extension = ProjectExtension.objects.filter(project=project).select_related("customer").first()
    lead, customer = project.project_lead, extension and extension.customer
    name = (lead and f"{lead.first_name} {lead.last_name}".strip()) or (lead and lead.display_name) or ""
    approved_at = extension and extension.approved_at
    return {
        "project": {
            "name": project.name,
            "number_switchgear": extension.number_switchgear if extension else "",
            "number_systems": extension.number_systems if extension else "",
            "kind": extension.kind if extension else "",
            "corrosion": extension.corrosion if extension else "",
            "color_ral": extension.color_ral if extension else "",
            "approved_on": _day(approved_at.astimezone(moment.tzinfo).date()) if approved_at else None,
            "lead": name,
            "progress": schedule["progress"],
        },
        "customer": {
            "name": customer.name if customer else "",
            "logo": f"data:{customer.logo_type};base64,{b64encode(customer.logo).decode()}"
            if customer and customer.logo
            else None,
        },
    }


def create_pdf(project, schedule, options, history, document_id, moment, revision=None):
    """Sends the plan to the live server, which draws the pages. ``history`` has the latest revision first."""
    is_english = options["language"] == "en"

    def translate(items):
        return [{**item, "name": ENGLISH.get(item["name"], item["name"])} if is_english else item for item in items]

    shows_progress = options["shows_progress"]
    data = get_project_data(project, schedule, moment)
    if not shows_progress:
        data["project"]["progress"] = None
    zone = moment.tzname()
    body = {
        "document": {
            "id": document_id,
            "revision": revision,
            "date": _day(moment.date()),
            "time": moment.strftime("%H:%M"),
            "timezone": TIMEZONE_NAMES.get(options["language"], {}).get(zone, zone),
            "language": options["language"],
            "page_size": options["page_size"],
            "company_line": get_company_line(project.workspace_id),
        },
        "options": {"shows_progress": shows_progress},
        **data,
        "phases": translate(schedule["phases"]),
        "tasks": schedule["tasks"],
        "milestones": translate(schedule["milestones"]),
        "revisions": [{**item, "changes": translate(item["changes"])} for item in history],
    }
    if not settings.LIVE_INTERNAL_URL:
        raise PlanUnavailable("LIVE_INTERNAL_URL is not set")
    try:
        response = requests.post(
            f"{settings.LIVE_INTERNAL_URL.rstrip('/')}/project-plan-pdf/",
            json=body,
            headers={"live-server-secret-key": settings.LIVE_SERVER_SECRET_KEY},
            timeout=60,
        )
    except requests.RequestException as error:
        raise PlanUnavailable(str(error)) from error
    if response.status_code != 200 or not response.content.startswith(b"%PDF"):
        raise PlanUnavailable(f"The live server answered with {response.status_code}")
    return response.content
