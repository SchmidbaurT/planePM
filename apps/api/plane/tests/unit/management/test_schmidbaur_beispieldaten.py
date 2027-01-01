# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from datetime import date, timedelta
from importlib import import_module
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection

from plane.db.management.commands.schmidbaur_beispieldaten import NAME, SLUG, arbeitstag
from plane.db.models import (
    Issue,
    IssueRelation,
    IssueResourceRequirement,
    Project,
    ProjectMilestone,
    ProjectTemplate,
    User,
    Workspace,
)
from plane.schmidbaur.models import IssueExtension, ProjectPhase

MODUL = "plane.db.management.commands.schmidbaur_beispieldaten"
BEFEHL = "schmidbaur_beispieldaten"


@pytest.fixture
def testumgebung(monkeypatch):
    monkeypatch.setenv("SCHMIDBAUR_TESTUMGEBUNG", "1")


@pytest.fixture
def blockier_regeln(resource_database_guard, transactional_db):
    """Die Datenbankregeln aus 0131, falls die Testdatenbank ohne Migrationen entstand."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT to_regprocedure('blocking_state_guard()')")
        if cursor.fetchone()[0] is None:
            cursor.execute(import_module("plane.db.migrations.0130_blocking_workflow").BLOCKING_SQL)


@pytest.mark.unit
@pytest.mark.parametrize(
    ("heute", "abstand", "erwartet"),
    [
        (date(2026, 12, 29), 0, date(2026, 12, 29)),
        # Neujahr und die Weihnachtstage zählen nicht mit
        (date(2026, 12, 31), 2, date(2027, 1, 5)),
        (date(2026, 12, 28), -1, date(2026, 12, 24)),
        (date(2027, 1, 2), 0, date(2027, 1, 4)),
        (date(2027, 1, 3), 1, date(2027, 1, 5)),
    ],
)
def test_arbeitstag_ueberspringt_freie_tage(heute, abstand, erwartet):
    assert arbeitstag(heute, abstand) == erwartet


@pytest.mark.unit
@pytest.mark.django_db
@pytest.mark.parametrize("wert", [None, "", "0"])
def test_ohne_testumgebung_passiert_nichts(create_user, monkeypatch, wert):
    monkeypatch.delenv("SCHMIDBAUR_TESTUMGEBUNG", raising=False)
    if wert is not None:
        monkeypatch.setenv("SCHMIDBAUR_TESTUMGEBUNG", wert)
    with pytest.raises(CommandError, match="nur in der Testumgebung"):
        call_command(BEFEHL, email=create_user.email, neu=True)
    assert not Workspace.objects.exists()


@pytest.mark.unit
@pytest.mark.django_db
def test_ohne_konto_kommt_ein_hinweis(testumgebung):
    with pytest.raises(CommandError, match="Zuerst unter /god-mode/"):
        call_command(BEFEHL)


@pytest.mark.unit
@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("wochentag", range(7))
def test_beispiele_gelten_an_jedem_wochentag(testumgebung, blockier_regeln, create_user, wochentag):
    heute = date(2027, 1, 4) + timedelta(days=wochentag)
    with patch(f"{MODUL}.timezone.localdate", return_value=heute):
        call_command(BEFEHL, email=create_user.email)

    assert Project.objects.filter(workspace__slug=SLUG).count() == 8
    assert Issue.objects.filter(state__is_blocked=True).count() == 1
    assert IssueRelation.objects.filter(relation_type="blocked_by").count() == 1
    assert IssueResourceRequirement.objects.exists()
    assert ProjectTemplate.objects.filter(is_shared=True).count() == 1
    assert ProjectMilestone.objects.filter(name="Liefertermin").count() == 8
    assert IssueExtension.objects.filter(progress__range=(5, 95)).exists()
    # Übergeordnete Aufgaben berechnen ihren Fortschritt selbst.
    assert not IssueExtension.objects.filter(issue__parent_issue__isnull=False, progress__gt=0).exists()
    # Ein Projekt kommt ohne Aufgaben aus, die nur so heißen wie ihre Stufe.
    assert not Issue.objects.filter(project__identifier="BCS", parent__isnull=False).exists()
    assert ProjectPhase.objects.count() == 80
    assert set(ProjectPhase.objects.filter(is_needed=False).values_list("phase__name", flat=True)) == {
        "Lackieren",
        "Endausbau",
    }
    # Alles aus dem Ablauf hat eine Stufe, nur die spontane Störung nicht.
    # Die Störung und die drei Beschlüsse der letzten Besprechung
    assert Issue.objects.filter(extension__phase__isnull=True).count() == 4
    assert not Issue.objects.filter(start_date__week_day__in=[1, 7]).exists()
    # Mit den erfundenen Personen kann sich niemand anmelden.
    assert not any(p.has_usable_password() for p in User.objects.filter(email__endswith=".invalid"))


@pytest.mark.unit
@pytest.mark.django_db(transaction=True)
def test_neu_ersetzt_nur_die_beispiele(testumgebung, blockier_regeln, create_user):
    eigener = Workspace.objects.create(name="Eigener Bereich", slug="eigener", owner=create_user)
    call_command(BEFEHL, email=create_user.email)
    anzahl = Issue.objects.count()
    with pytest.raises(CommandError, match="schon da"):
        call_command(BEFEHL, email=create_user.email)

    Issue.objects.filter(name="Kickoff intern").update(name="Verändert")
    call_command(BEFEHL, email=create_user.email, neu=True)

    assert Issue.objects.count() == anzahl
    assert not Issue.objects.filter(name="Verändert").exists()
    assert Workspace.objects.filter(pk=eigener.pk).exists()


@pytest.mark.unit
@pytest.mark.django_db(transaction=True)
def test_fremder_bereich_mit_gleichem_kuerzel_bleibt(testumgebung, create_user):
    fremd = Workspace.objects.create(name="Mein Bereich", slug=SLUG, owner=create_user)
    assert fremd.name != NAME
    with pytest.raises(CommandError, match="gehört nicht zu den Beispielen"):
        call_command(BEFEHL, email=create_user.email, neu=True)
    assert Workspace.objects.filter(pk=fremd.pk).exists()
