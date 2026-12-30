# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Public holidays in Bavaria and the periods a workspace has entered itself."""

from datetime import date, timedelta

from dateutil.easter import easter


def _fixed(month, day):
    return lambda year: date(year, month, day)


def _after_easter(days):
    return lambda year: easter(year) + timedelta(days=days)


# Mariä Himmelfahrt only is a holiday in towns with a Catholic majority, so it can be switched off
HOLIDAYS = {
    "new_year": ("Neujahr", _fixed(1, 1)),
    "epiphany": ("Heilige Drei Könige", _fixed(1, 6)),
    "good_friday": ("Karfreitag", _after_easter(-2)),
    "easter_monday": ("Ostermontag", _after_easter(1)),
    "labour_day": ("Tag der Arbeit", _fixed(5, 1)),
    "ascension": ("Christi Himmelfahrt", _after_easter(39)),
    "whit_monday": ("Pfingstmontag", _after_easter(50)),
    "corpus_christi": ("Fronleichnam", _after_easter(60)),
    "assumption": ("Mariä Himmelfahrt", _fixed(8, 15)),
    "german_unity": ("Tag der Deutschen Einheit", _fixed(10, 3)),
    "all_saints": ("Allerheiligen", _fixed(11, 1)),
    "christmas_day": ("1. Weihnachtstag", _fixed(12, 25)),
    "boxing_day": ("2. Weihnachtstag", _fixed(12, 26)),
}

YEARS_BACK, YEARS_AHEAD = 5, 15


def get_years(today: date) -> range:
    return range(today.year - YEARS_BACK, today.year + YEARS_AHEAD + 1)


def get_days_off(workspace_id, today: date) -> frozenset[date]:
    """Days on which nothing is planned, apart from weekends."""
    from plane.schmidbaur.models import CalendarEntry, WorkCalendar

    ignored = WorkCalendar.objects.filter(pk=workspace_id).values_list("ignored_holidays", flat=True).first() or []
    days = {
        get_date(year) for key, (_, get_date) in HOLIDAYS.items() if key not in ignored for year in get_years(today)
    }
    for start, end in CalendarEntry.objects.filter(workspace_id=workspace_id, is_day_off=True).values_list(
        "start_date", "end_date"
    ):
        days.update(start + timedelta(days=offset) for offset in range((end - start).days + 1))
    return frozenset(days)
