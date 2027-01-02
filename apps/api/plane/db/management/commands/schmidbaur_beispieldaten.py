# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Legt erfundene Beispielprojekte für die Testumgebung an.

Aufruf im Codespace: bash codespace.sh beispieldaten

Alle Termine werden relativ zu heute berechnet, damit die Beispiele nie veralten.
Kunden, Personen und Projekte sind frei erfunden.
"""

# Python imports
import json
import os
import struct
import zlib
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from functools import cache
from zoneinfo import ZoneInfo

# Third party imports
from crum import impersonate

# Django imports
from django.core.serializers.json import DjangoJSONEncoder
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

# Module imports
from plane.db.models import (
    DEFAULT_STATES,
    Issue,
    IssueAssignee,
    IssueRelation,
    IssueResourceRequirement,
    Profile,
    Project,
    ProjectMember,
    ProjectMilestone,
    ResourceBlackout,
    State,
    User,
    Workspace,
    WorkspaceMember,
    WorkspaceResource,
)
from plane.license.models import InstanceAdmin
from plane.schmidbaur.models import (
    CalendarEntry,
    Customer,
    DocumentSettings,
    IssueExtension,
    Meeting,
    MeetingDecision,
    MeetingProject,
    MeetingTopic,
    MilestoneExtension,
    ProjectExtension,
    RelationExtension,
    ProjectPhase,
)
from plane.utils.meeting import get_name, get_snapshot, read_meeting
from plane.utils.phases import create_default_phases
from plane.utils.issue_blocking import blocking_states, set_blockers
from plane.utils.project_templates import capture_project_template
from plane.utils.work_calendar import HOLIDAYS

SLUG = "beispiel"
NAME = "Beispielbetrieb"
ZEITZONE = "Europe/Berlin"
# ".invalid" ist für Beispiele reserviert, dorthin kann nie eine E-Mail gehen.
MAIL_ENDUNG = "beispiel.invalid"

# Nummer, Ansprechpartner und die Farben ihres gezeichneten Logos. Alles erfunden.
KUNDEN = {
    "Musterkunde Energie": ("0010004711", "Petra Muster", (0, 94, 162), (255, 184, 28)),
    "Beispiel Netze": ("0010004712", "Olaf Beispiel", (0, 122, 83), (164, 210, 51)),
    "Speicher Mustertal": ("0010004713", "Inga Test", (178, 34, 52), (45, 52, 64)),
    "Hafenbetrieb Probe": ("0010004714", "Karl Probe", (94, 53, 177), (38, 166, 154)),
    "Werft Beispiel": ("0010004715", "Uta Entwurf", (191, 87, 0), (33, 33, 33)),
    "Stahlwerk Muster": ("0010004716", "Jan Vorlage", (21, 101, 192), (239, 83, 80)),
    "Wasserwerk Probe": ("0010004717", "Mia Muster", (85, 107, 47), (205, 133, 63)),
    "Kieswerk Beispiel": ("0010004718", "Tom Test", (0, 131, 143), (255, 167, 38)),
}

KOLLEGEN = [("Anna", "Muster"), ("Ben", "Beispiel"), ("Clara", "Test"), ("David", "Probe"), ("Eva", "Entwurf")]

RESSOURCEN = {
    "Lackierkabine": ("Oberfläche", "Halle 2"),
    "Laserschneidanlage": ("Blechbearbeitung", "Halle 1"),
    "Abkantpresse": ("Blechbearbeitung", "Halle 1"),
}

# Je Stufe: (Aufgabe, Beginn, Dauer) in Arbeitstagen ab Projektstart.
CONTAINER = [
    ("Projektplanung", [("Kickoff intern", 0, 1), ("Terminplan abstimmen", 1, 3), ("Klärungsliste mit Kunde", 3, 3)]),
    (
        "Konstruktion",
        [
            ("Grundrahmen konstruieren", 6, 8),
            ("Wände und Dach konstruieren", 10, 10),
            ("Türen und Durchführungen konstruieren", 16, 7),
            ("Fertigungszeichnungen ableiten", 22, 6),
            ("Kundenfreigabe einholen", 28, 3),
        ],
    ),
    (
        "Arbeitsvorbereitung",
        [("Stücklisten prüfen", 31, 3), ("Arbeitspläne anlegen", 33, 4), ("Schachtelpläne Laser erstellen", 35, 3)],
    ),
    (
        "Einkauf",
        [
            ("Klimagerät bestellen", 20, 3),
            ("Stahl und Bleche bestellen", 31, 2),
            ("Materialeingang prüfen", 45, 3),
        ],
    ),
    (
        "Fertigung",
        [
            ("Bleche lasern", 48, 4),
            ("Bleche kanten", 52, 4),
            ("Grundrahmen schweißen", 52, 7),
            ("Wände und Dach schweißen", 57, 8),
            ("Türen fertigen", 59, 6),
            ("Schweißnähte verputzen", 65, 4),
        ],
    ),
    (
        "Lackieren",
        [
            ("Strahlen", 70, 2),
            ("Grundieren", 72, 2),
            ("Decklack auftragen", 74, 2),
            ("Schichtdicke messen", 76, 1),
        ],
    ),
    (
        "Endausbau",
        [
            ("Dämmung einbauen", 78, 3),
            ("Innenverkleidung montieren", 81, 4),
            ("Klimagerät einbauen", 83, 3),
            ("Beleuchtung und Steckdosen", 85, 3),
            ("Schaltanlage einbringen", 87, 3),
        ],
    ),
    ("Qualitätssicherung", [("Maßprüfung", 90, 1), ("Dichtheitsprüfung", 91, 1), ("Abnahme mit Kunde", 92, 2)]),
    ("Inbetriebnahme", [("Funktionsprüfung", 94, 2), ("Protokoll erstellen", 96, 1)]),
    ("Versand", [("Schwertransport anmelden", 86, 4), ("Verpacken und sichern", 97, 2), ("Verladen", 99, 1)]),
]

KRANKABINE = [
    ("Projektplanung", [("Kickoff intern", 0, 1), ("Terminplan abstimmen", 1, 3)]),
    (
        "Konstruktion",
        [
            ("Kabine konstruieren", 4, 10),
            ("Verglasung auslegen", 10, 5),
            ("Fertigungszeichnungen ableiten", 14, 5),
            ("Kundenfreigabe einholen", 19, 3),
        ],
    ),
    ("Arbeitsvorbereitung", [("Stücklisten prüfen", 22, 2), ("Arbeitspläne anlegen", 23, 3)]),
    ("Einkauf", [("Fahrerstuhl bestellen", 14, 2), ("Scheiben bestellen", 20, 2), ("Materialeingang prüfen", 32, 2)]),
    (
        "Fertigung",
        [
            ("Bleche lasern", 30, 2),
            ("Bleche kanten", 32, 2),
            ("Kabinenrahmen schweißen", 34, 6),
            ("Tür und Fensterrahmen schweißen", 37, 5),
        ],
    ),
    ("Lackieren", [("Grundieren", 43, 2), ("Decklack auftragen", 45, 2), ("Schichtdicke messen", 47, 1)]),
    (
        "Endausbau",
        [
            ("Scheiben einsetzen", 49, 3),
            ("Dämmung und Verkleidung", 51, 4),
            ("Fahrerstuhl und Bedienpulte", 54, 3),
            ("Elektrik anschließen", 56, 4),
        ],
    ),
    ("Qualitätssicherung", [("Endprüfung", 60, 2), ("Abnahme mit Kunde", 62, 1)]),
    ("Inbetriebnahme", [("Funktionsprüfung", 63, 2)]),
    ("Versand", [("Verpacken und sichern", 65, 1), ("Verladen", 66, 1)]),
]

SCHALTSCHRANK = [
    ("Projektplanung", [("Kickoff intern", 0, 1), ("Schaltplan vom Kunden prüfen", 1, 3)]),
    (
        "Konstruktion",
        [
            ("Aufbauplan erstellen", 4, 5),
            ("Stromlaufplan anpassen", 6, 6),
            ("Kundenfreigabe einholen", 12, 3),
        ],
    ),
    ("Arbeitsvorbereitung", [("Stücklisten prüfen", 15, 2), ("Beschriftung vorbereiten", 16, 2)]),
    ("Einkauf", [("Komponenten bestellen", 15, 2), ("Gehäuse bestellen", 15, 1), ("Wareneingang prüfen", 24, 2)]),
    (
        "Fertigung",
        [
            ("Montageplatte bohren", 26, 2),
            ("Schrank bestücken", 28, 4),
            ("Verdrahten", 31, 7),
            ("Türeinbauten montieren", 35, 3),
        ],
    ),
    ("Qualitätssicherung", [("Prüfung nach DIN EN 61439", 38, 2), ("Prüfprotokoll erstellen", 40, 1)]),
    ("Inbetriebnahme", [("Werksabnahme mit Kunde", 41, 1)]),
    ("Versand", [("Verpacken und versenden", 42, 1)]),
]

# Diese Aufgaben belegen eine Ressource.
BELEGT = {
    "Strahlen": "Lackierkabine",
    "Grundieren": "Lackierkabine",
    "Decklack auftragen": "Lackierkabine",
    "Bleche lasern": "Laserschneidanlage",
    "Bleche kanten": "Abkantpresse",
}

# Fremdarbeiten: der (erfundene) Dienstleister, und wie viele Arbeitstage später als geplant er zurückliefert.
EXTERN = {
    "Schwertransport anmelden": ("Beispiel Schwertransporte", 0),
    "Verladen": ("Beispiel Schwertransporte", 0),
    "Dichtheitsprüfung": ("Prüfdienst Muster", 0),
    "Verpacken und versenden": ("Spedition Beispiel", 0),
    "Schichtdicke messen": ("Prüfdienst Muster", 0),
    "Dämmung einbauen": ("Dämmtechnik Muster", 2),
    "Scheiben einsetzen": ("Glaserei Muster", 1),
}

# tag: Wie viele Arbeitstage das Projekt schon läuft (negativ: beginnt erst noch).
# soll_frueher: Um so viele Arbeitstage war das Ende der Stufe ursprünglich früher vereinbart.
# verzug: Um so viele Arbeitstage hinkt die Arbeit dem Plan hinterher.
# puffer: Arbeitstage Puffer vor dem Liefertermin, und wie viele davon noch frei sind.
PROJEKTE = [
    {
        "name": "Trafocontainer Nord",
        "kuerzel": "TCN",
        "puffer": (5, 5),
        "kunde": "Musterkunde Energie",
        "plan": CONTAINER,
        "tag": 60,
        "soll_frueher": {"Fertigung": 2, "Lackieren": 1},
    },
    {
        "name": "Schaltanlagencontainer West",
        "kuerzel": "SCW",
        "puffer": (10, 4),
        "kunde": "Beispiel Netze",
        "plan": CONTAINER,
        "tag": 80,
        "verzug": 7,
    },
    {
        "name": "Batteriecontainer Süd",
        "kuerzel": "BCS",
        "puffer": (5, 5),
        "kunde": "Speicher Mustertal",
        "plan": CONTAINER,
        "tag": 15,
        "soll_frueher": {"Konstruktion": 3},
        # Nur Stufen, keine zusätzliche Aufgabe je Stufe. So sieht der Projektplan am klarsten aus.
        "sammelaufgaben": False,
    },
    {
        "name": "Krankabine Hafen",
        "kuerzel": "KRH",
        "puffer": (5, 0),
        "kunde": "Hafenbetrieb Probe",
        "plan": KRANKABINE,
        "tag": 43,
        "blockiert": ("Decklack auftragen", "Farbton mit Kunde klären"),
    },
    {
        "name": "Krankabine Werft",
        "kuerzel": "KRW",
        "puffer": (3, 3),
        "kunde": "Werft Beispiel",
        "plan": KRANKABINE,
        "tag": 62,
    },
    {
        "name": "Krankabine Stahlwerk",
        "kuerzel": "KRS",
        "puffer": (5, 5),
        "kunde": "Stahlwerk Muster",
        "plan": KRANKABINE,
        "tag": -5,
    },
    {
        "name": "Schaltschrank Pumpwerk",
        "kuerzel": "SSP",
        "puffer": (4, 1),
        "kunde": "Wasserwerk Probe",
        "plan": SCHALTSCHRANK,
        "tag": 30,
    },
    {
        "name": "Steuerschrank Förderband",
        "kuerzel": "SSF",
        "kunde": "Kieswerk Beispiel",
        "plan": SCHALTSCHRANK,
        "tag": 8,
        "terminkonflikt": "Schrank bestücken",
    },
]


def logo(farbe, akzent, breite=240, hoehe=120):
    """Ein einfaches PNG mit durchsichtigem Grund: ein Kreis und zwei Balken."""

    def punkt(x, y):
        if (x - 60) ** 2 + (y - 60) ** 2 <= 48**2:
            return (*farbe, 255) if x + y < 120 else (*akzent, 255)
        if 124 <= x < 228 and (36 <= y < 56 or 68 <= y < 82):
            return (*(farbe if y < 60 else akzent), 255)
        return (0, 0, 0, 0)

    zeilen = b"".join(b"\0" + bytes(wert for x in range(breite) for wert in punkt(x, y)) for y in range(hoehe))

    def block(art, daten):
        return struct.pack(">I", len(daten)) + art + daten + struct.pack(">I", zlib.crc32(art + daten))

    kopf = struct.pack(">IIBBBBB", breite, hoehe, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + block(b"IHDR", kopf) + block(b"IDAT", zlib.compress(zeilen)) + block(b"IEND", b"")


@cache
def feiertage(jahr):
    return {datum(jahr) for _, datum in HOLIDAYS.values()}


def ist_frei(tag):
    return tag.weekday() > 4 or tag in feiertage(tag.year)


def arbeitstag(heute, abstand):
    """Datum, das so viele Arbeitstage (Mo bis Fr ohne Feiertage) von heute entfernt ist."""
    # An einem freien Tag zählt der nächste Arbeitstag als heute.
    tag = heute
    while ist_frei(tag):
        tag += timedelta(days=1)
    schritt = 1 if abstand > 0 else -1
    for _ in range(abs(abstand)):
        tag += timedelta(days=schritt)
        while ist_frei(tag):
            tag += timedelta(days=schritt)
    return tag


class Command(BaseCommand):
    help = "Legt erfundene Beispielprojekte in der Testumgebung an"

    def add_arguments(self, parser):
        parser.add_argument("--email", help="Konto, dem die Beispiele gehören. Ohne Angabe das erste Admin-Konto.")
        parser.add_argument("--neu", action="store_true", help="Vorhandene Beispiele löschen und frisch anlegen")

    def handle(self, *args, **options):
        # Die Variable setzt nur .devcontainer/docker-compose.yml.
        if os.environ.get("SCHMIDBAUR_TESTUMGEBUNG") != "1":
            raise CommandError("Beispieldaten gibt es nur in der Testumgebung. Hier wurde nichts verändert.")

        konto = self.konto(options["email"])
        with transaction.atomic(), impersonate(konto):
            vorhanden = Workspace.all_objects.filter(slug=SLUG).first()
            if vorhanden and not options["neu"]:
                raise CommandError('Die Beispiele sind schon da. Frisch anlegen: "beispieldaten neu"')
            if vorhanden:
                # Nur der eigene Beispielbereich, nie ein selbst angelegter mit gleichem Kürzel.
                if vorhanden.name != NAME:
                    raise CommandError(f'Der Arbeitsbereich "{vorhanden.name}" gehört nicht zu den Beispielen.')
                # Erst Störungen auflösen: Sonst will die Datenbank beim Löschen noch
                # einen Verlaufseintrag für das gerade gelöschte Projekt schreiben.
                IssueRelation.objects.filter(workspace=vorhanden, relation_type="blocked_by").update(
                    deleted_at=timezone.now()
                )
                vorhanden.delete(soft=False)
            self.anlegen(konto)

        aufgaben = Issue.objects.filter(workspace__slug=SLUG).count()
        self.stdout.write(self.style.SUCCESS(f'{len(PROJEKTE)} Projekte mit {aufgaben} Aufgaben in "{NAME}" angelegt.'))

    def konto(self, email):
        if email:
            konto = User.objects.filter(email=email.strip().lower(), is_active=True).first()
        else:
            admin = InstanceAdmin.objects.filter(user__is_active=True).select_related("user").order_by("created_at")
            konto = admin[0].user if admin else None
        if konto is None:
            raise CommandError("Kein passendes Konto gefunden. Zuerst unter /god-mode/ das Testkonto anlegen.")
        return konto

    def kollege(self, vorname, nachname):
        """Erfundene Person ohne Passwort, mit der sich niemand anmelden kann."""
        email = f"{vorname}.{nachname}@{MAIL_ENDUNG}".lower()
        person = User.objects.filter(email=email).first()
        if person is None:
            person = User(
                email=email,
                username=email,
                first_name=vorname,
                last_name=nachname,
                display_name=f"{vorname} {nachname}",
            )
            person.set_unusable_password()
            person.save()
            Profile.objects.create(user=person, is_onboarded=True, language="de", start_of_the_week=Profile.MONDAY)
        return person

    def anlegen(self, konto):
        self.heute = timezone.localdate(timezone=ZoneInfo(ZEITZONE))
        self.konto_admin = konto
        self.bereich = Workspace.objects.create(
            name=NAME, slug=SLUG, owner=konto, organization_size="11-50", timezone=ZEITZONE
        )
        self.team = [self.kollege(*person) for person in KOLLEGEN]
        WorkspaceMember.objects.create(workspace=self.bereich, member=konto, role=20)
        for person in self.team:
            WorkspaceMember.objects.create(workspace=self.bereich, member=person, role=15)
            Profile.objects.filter(user=person).update(last_workspace_id=self.bereich.id)
        # Nach der Anmeldung direkt in den Beispielen landen, ohne Einrichtungsfragen.
        profil, _ = Profile.objects.get_or_create(user=konto)
        profil.last_workspace_id = self.bereich.id
        profil.start_of_the_week = Profile.MONDAY
        profil.is_onboarded = True
        profil.is_tour_completed = True
        profil.onboarding_step = {
            "profile_complete": True,
            "workspace_create": True,
            "workspace_invite": True,
            "workspace_join": True,
        }
        profil.save()

        self.ressourcen = {
            name: WorkspaceResource.objects.create(workspace=self.bereich, name=name, category=kategorie, location=ort)
            for name, (kategorie, ort) in RESSOURCEN.items()
        }
        DocumentSettings.objects.create(
            workspace=self.bereich,
            company_line="Musterfirma GmbH, Musterstraße 1, 12345 Musterstadt, Telefon 01234 5678, www.example.com",
        )
        self.belegung = defaultdict(set)
        self.stufen = {stufe.name: stufe for stufe in create_default_phases(self.bereich)}

        winter = self.heute.year if self.heute.month > 3 else self.heute.year - 1
        for jahr in (winter, winter + 1):
            for name, start, ende in (
                ("Betriebsurlaub Weihnachten", date(jahr, 12, 24), date(jahr + 1, 1, 5)),
                ("Betriebsurlaub Sommer", date(jahr + 1, 8, 9), date(jahr + 1, 8, 20)),
            ):
                CalendarEntry.objects.create(workspace=self.bereich, name=name, start_date=start, end_date=ende)

        self.kunden = {
            name: Customer.objects.create(
                workspace=self.bereich,
                name=name,
                number=nummer,
                contact_name=person,
                contact_email=f"{person.lower().replace(' ', '.')}@example.com",
                logo=logo(farbe, akzent),
                logo_type="image/png",
                logo_version=nummer,
            )
            for name, (nummer, person, farbe, akzent) in KUNDEN.items()
        }

        projekte = [self.projekt(nummer, daten) for nummer, daten in enumerate(PROJEKTE)]
        self.wartung("Laserschneidanlage", 2, "Jährliche Wartung")
        capture_project_template(
            projekte[0], konto, "Container Standard", "Ablauf für Technikcontainer mit allen Stufen", is_shared=True
        )
        self.besprechung({projekt.name: projekt for projekt in projekte})

    def besprechung(self, projekte):
        """Die Besprechung der letzten Woche mit ihren Beschlüssen und Themen für die nächste."""
        west, hafen = projekte["Schaltanlagencontainer West"], projekte["Krankabine Hafen"]
        gehalten = timezone.now() - timedelta(days=4)
        letzte = Meeting.objects.create(
            workspace=self.bereich, number=1, participants=", ".join(f"{p.first_name} {p.last_name}" for p in self.team)
        )
        for projekt, name, person, tage, ist_fertig in (
            (west, "Klimagerät beim Lieferanten nachfragen", 1, 2, False),
            (west, "Schwertransport reservieren", 3, -3, True),
            (hafen, "Farbton schriftlich bestätigen lassen", 2, -1, False),
        ):
            status = State.objects.get(
                project=projekt, group="completed" if ist_fertig else "unstarted", is_blocked=False
            )
            tag = arbeitstag(self.heute, tage)
            aufgabe = Issue.objects.create(
                project=projekt, workspace=self.bereich, name=name, state=status, start_date=tag, target_date=tag
            )
            IssueAssignee.objects.create(
                issue=aufgabe, assignee=self.team[person], project=projekt, workspace=self.bereich
            )
            MeetingDecision.objects.create(issue=aufgabe, meeting=letzte)
        MeetingProject.objects.create(
            meeting=letzte,
            project=west,
            note="Lackierung läuft, die Farbe kam zwei Tage später. Der Liefertermin hält noch.",
            is_discussed=True,
            updated_by_name=get_name(self.team[1]),
        )
        inhalt = json.loads(json.dumps(read_meeting(self.bereich, self.konto_admin), cls=DjangoJSONEncoder))
        stand = get_snapshot(self.bereich, inhalt)
        # Seitdem ist etwas passiert
        for projekt in stand.values():
            if projekt["progress"] and projekt["progress"] < 100:
                projekt["progress"] = max(0, projekt["progress"] - 12)
        for meilenstein in stand[str(west.id)]["milestones"]:
            if meilenstein["name"] == "Liefertermin":
                meilenstein["date"] = (date.fromisoformat(meilenstein["date"]) - timedelta(days=7)).isoformat()
        letzte.content, letzte.snapshot = inhalt, stand
        letzte.closed_at, letzte.held_on = gehalten, gehalten.date()
        letzte.closed_by, letzte.closed_by_name = self.konto_admin, self.konto_admin.display_name
        letzte.save()
        for projekt, text in (
            (None, "Urlaubsplanung für den Sommer abstimmen"),
            (west, "Kunde möchte zur Abnahme mit vier Personen kommen"),
        ):
            MeetingTopic.objects.create(
                workspace=self.bereich,
                project=projekt,
                text=text,
                created_by=self.team[0],
                created_by_name=get_name(self.team[0]),
            )

    def projekt(self, nummer, daten):
        leitung = self.team[nummer % len(self.team)]
        art = {"Kran": "crane_cabin", "Scha": "cabinet", "Steu": "cabinet"}.get(daten["name"][:4], "container")
        art = "container" if "container" in daten["name"].lower() else art
        projekt = Project.objects.create(
            workspace=self.bereich,
            name=daten["name"],
            identifier=daten["kuerzel"],
            description=f"Erfundenes Beispielprojekt für {daten['kunde']}.",
            project_lead=leitung,
            network=2,
            page_view=False,
            logo_props={"in_use": "icon", "icon": {"name": f"schmidbaur_{art}", "color": "#6d7b8a"}},
        )
        # Bei jedem zweiten Projekt hat der Kunde schon freigegeben
        freigabe = timezone.now() - timedelta(days=9 + nummer) if nummer % 2 == 0 else None
        ProjectExtension.objects.create(
            project=projekt,
            customer=self.kunden[daten["kunde"]],
            # Bei dreien ist statt des Kundenlogos das Symbol der Projektart zu sehen
            uses_customer_logo=nummer % 3 != 2,
            kind=art,
            number_switchgear=f"P01-00{4100 + nummer * 7}",
            number_systems=f"P02-00{8200 + nummer * 11}" if art != "cabinet" else "",
            corrosion=["C3", "C4", "C5"][nummer % 3],
            color_ral=["7035", "5010", "9016", "2004"][nummer % 4],
            approved_at=freigabe,
            approved_by=leitung if freigabe else None,
        )
        ProjectMember.objects.create(project=projekt, member=self.konto_admin, role=20)
        for person in self.team:
            ProjectMember.objects.create(project=projekt, member=person, role=20 if person == leitung else 15)

        # Dieselben Status wie bei einem von Hand angelegten Projekt.
        State.objects.bulk_create([State(project=projekt, workspace=self.bereich, **werte) for werte in DEFAULT_STATES])
        blocking_states(projekt)
        status = {state.group: state for state in State.objects.filter(project=projekt, is_blocked=False)}

        aufgaben = {}
        reihenfolge = []
        for stufe, schritte in daten["plan"]:
            beginn = min(start for _, start, _ in schritte)
            ende = max(start + dauer for _, start, dauer in schritte)
            eltern = None
            if daten.get("sammelaufgaben", True):
                eltern = self.aufgabe(projekt, status, daten, stufe, beginn, ende - beginn, ist_sammel=True)
                IssueExtension.objects.create(issue=eltern, phase=self.stufen[stufe])
                aufgaben[stufe] = eltern
                reihenfolge.append(eltern)
            for name, start, dauer in schritte:
                if name == daten.get("terminkonflikt"):
                    start -= 4
                kind = self.aufgabe(projekt, status, daten, name, start, dauer, eltern)
                IssueExtension.objects.update_or_create(issue=kind, defaults={"phase": self.stufen[stufe]})
                aufgaben[name] = kind
                reihenfolge.append(kind)
                person = self.team[(nummer + len(reihenfolge)) % len(self.team)]
                if len(reihenfolge) % 6 == 0:
                    person = self.konto_admin
                IssueAssignee.objects.create(issue=kind, assignee=person, project=projekt, workspace=self.bereich)
                self.fremdarbeit(kind, name, start + dauer - 1 - daten["tag"])
                self.belegen(kind, daten, name, start, dauer)

        self.stufenplan(projekt, daten, leitung)
        self.abhaengigkeiten(projekt, daten["plan"], aufgaben)
        self.meilensteine(projekt, daten, aufgaben, leitung)

        if "blockiert" in daten:
            ziel, grund = daten["blockiert"]
            stoerung = Issue.objects.create(
                project=projekt,
                workspace=self.bereich,
                name=grund,
                state=status["started"],
                priority="urgent",
                start_date=arbeitstag(self.heute, -2),
                target_date=arbeitstag(self.heute, 1),
            )
            IssueAssignee.objects.create(
                issue=stoerung, assignee=self.konto_admin, project=projekt, workspace=self.bereich
            )
            set_blockers(aufgaben[ziel], [stoerung.id], self.konto_admin)
            reihenfolge.append(stoerung)

        # Reihenfolge wie im Ablauf, nicht nach Status sortiert.
        for platz, eintrag in enumerate(reihenfolge, start=1):
            Issue.objects.filter(pk=eintrag.pk).update(sort_order=platz * 10000)
        return projekt

    def aufgabe(self, projekt, status, daten, name, start, dauer, eltern=None, ist_sammel=False):
        """Status ergibt sich aus Plan und Verzug, die Termine bleiben wie geplant."""
        erreicht = daten["tag"] - daten.get("verzug", 0)
        ende = start + dauer - 1
        if ende < erreicht:
            gruppe = "completed"
        elif start <= erreicht:
            gruppe = "started"
        else:
            gruppe = "unstarted"
        faellig = arbeitstag(self.heute, ende - daten["tag"])
        eintrag = Issue.objects.create(
            project=projekt,
            workspace=self.bereich,
            name=name,
            state=status[gruppe],
            parent=eltern,
            priority="high" if gruppe == "started" and not ist_sammel else "none",
            start_date=arbeitstag(self.heute, start - daten["tag"]),
            target_date=faellig,
        )
        if gruppe == "started" and not ist_sammel:
            # Etwa so weit, wie Tage vergangen sind. Übergeordnete Aufgaben berechnen ihren Stand selbst.
            stand = 5 * max(1, min(19, round(20 * (erreicht - start + 0.5) / dauer)))
            IssueExtension.objects.create(issue=eintrag, progress=stand)
        if gruppe == "completed":
            Issue.objects.filter(pk=eintrag.pk).update(completed_at=self.nachmittag(faellig))
        return eintrag

    def fremdarbeit(self, eintrag, name, ende):
        if name not in EXTERN:
            return
        dienstleister, tage = EXTERN[name]
        IssueExtension.objects.filter(issue=eintrag).update(
            execution="external",
            supplier=dienstleister,
            order_number=f"B-{eintrag.project.identifier}-{eintrag.sequence_id:03}",
            sent_on=eintrag.start_date,
            returns_on=arbeitstag(self.heute, ende + tage),
        )

    def nachmittag(self, tag):
        return min(datetime.combine(tag, time(15), tzinfo=ZoneInfo(ZEITZONE)), timezone.now())

    def belegen(self, eintrag, daten, name, start, dauer):
        """Belegt eine Ressource, aber nie doppelt. Doppelbelegung lehnt die Datenbank ab."""
        ressource = BELEGT.get(name)
        if ressource is None or eintrag.state.group == "completed":
            return
        tage = {start + versatz - daten["tag"] for versatz in range(dauer)}
        if tage & self.belegung[ressource]:
            return
        self.belegung[ressource] |= tage
        IssueResourceRequirement.objects.create(
            issue=eintrag,
            resource=self.ressourcen[ressource],
            project=eintrag.project,
            workspace=self.bereich,
            allocation_percent=100,
        )

    def wartung(self, ressource, dauer, grund):
        """Sperrzeit in der ersten freien Lücke ab übernächster Woche."""
        beginn = 10
        while self.belegung[ressource] & set(range(beginn, beginn + dauer)):
            beginn += 1
        ResourceBlackout.objects.create(
            workspace=self.bereich,
            resource=self.ressourcen[ressource],
            start_date=arbeitstag(self.heute, beginn),
            target_date=arbeitstag(self.heute, beginn + dauer - 1),
            reason=grund,
        )

    def stufenplan(self, projekt, daten, leitung):
        """Soll-Zeitraum je Stufe. Wo etwas anders geplant war, weichen die Aufgaben heute davon ab."""
        plan = dict(daten["plan"])
        for nummer, (stufe, phase) in enumerate(self.stufen.items()):
            schritte = plan.get(stufe)
            if not schritte:
                ProjectPhase.objects.create(project=projekt, phase=phase, is_needed=False)
                continue
            beginn = min(start for _, start, _ in schritte) - daten["tag"]
            ende = max(start + dauer - 1 for _, start, dauer in schritte) - daten["tag"]
            ProjectPhase.objects.create(
                project=projekt,
                phase=phase,
                start_date=arbeitstag(self.heute, beginn),
                end_date=arbeitstag(self.heute, ende - daten.get("soll_frueher", {}).get(stufe, 0)),
                owner=self.team[nummer % len(self.team)] if nummer else leitung,
            )

    def abhaengigkeiten(self, projekt, plan, aufgaben):
        """Ende-Anfang-Kette durch die Einzelaufgaben, soweit der Plan sie nacheinander vorsieht."""
        schritte = sorted((schritt for _, gruppe in plan for schritt in gruppe), key=lambda schritt: schritt[1])
        for name, start, _ in schritte:
            vorher = [s for s in schritte if s[1] + s[2] <= start]
            if not vorher:
                continue
            vorgaenger = max(vorher, key=lambda schritt: (schritt[1] + schritt[2], schritt[1]))
            beziehung = IssueRelation.objects.create(
                project=projekt,
                workspace=self.bereich,
                issue=aufgaben[vorgaenger[0]],
                related_issue=aufgaben[name],
                relation_type="finish_to_start",
            )
            if vorgaenger[0] == "Schichtdicke messen":
                # Der Lack muss erst durchhärten
                RelationExtension.objects.create(relation=beziehung, buffer_days=1)

    def meilensteine(self, projekt, daten, aufgaben, leitung):
        verzug = daten.get("verzug", 0)
        erreicht = daten["tag"] - verzug
        plan = {name: start + dauer - 1 for _, gruppe in daten["plan"] for name, start, dauer in gruppe}
        puffer, frei = daten.get("puffer", (0, 0))
        # Der verschobene Liefertermin schafft schon so viel Luft
        frei -= verzug
        abnahme = next(name for name in ("Abnahme mit Kunde", "Werksabnahme mit Kunde") if name in plan)
        punkte = [
            ("Kundenfreigabe", plan["Kundenfreigabe einholen"], "Kundenfreigabe einholen", "standard"),
            ("Abnahme", plan[abnahme], abnahme, "visit"),
            ("Liefertermin", max(plan.values()) + 1 + frei, daten["plan"][-1][1][-1][0], "delivery"),
        ]
        if "Funktionsprüfung" in plan:
            punkte.append(
                ("Inbetriebnahme beim Kunden", max(plan.values()) + 4 + frei + verzug, "Verladen", "commissioning")
            )
        if daten["kuerzel"] == "KRH":
            # Einer, der überfällig ist
            punkte.append(("Farbton vom Kunden bestätigt", daten["tag"] - 3, "Kundenfreigabe einholen", "standard"))
        for name, tag, aufgabe, art in punkte:
            termin = arbeitstag(self.heute, tag - daten["tag"])
            fertig = tag < erreicht and not name.startswith("Farbton")
            verlauf = [self.eintrag("created")]
            urspruenglich = termin
            # Beim verspäteten Projekt wurde der Liefertermin schon einmal verschoben.
            if name == "Liefertermin" and verzug:
                termin = arbeitstag(self.heute, tag - daten["tag"] + verzug)
                verlauf.append(
                    self.eintrag(
                        "updated",
                        reason="Material kam zu spät, mit dem Kunden abgestimmt",
                        changes={"target_date": {"from": str(urspruenglich), "to": str(termin)}},
                    )
                )
            punkt = ProjectMilestone.objects.create(
                workspace=self.bereich,
                project=projekt,
                name=name,
                target_date=termin,
                original_target_date=urspruenglich,
                owner=leitung,
                completed_at=self.nachmittag(termin) if fertig else None,
                completed_by=leitung if fertig else None,
                history=verlauf,
            )
            verknuepft = [aufgaben[aufgabe]]
            if art == "delivery":
                # Bis zur Lieferung muss alles fertig sein
                verknuepft = [einzelne for einzelne in aufgaben.values() if not einzelne.parent_id]
            elif art == "visit" and daten["kuerzel"] == "KRS":
                # Einer, der gefährdet ist: Das Verladen endet erst nach der Abnahme
                verknuepft.append(aufgaben["Verladen"])
            punkt.issues.set(verknuepft)
            MilestoneExtension.objects.create(
                milestone=punkt,
                kind=art,
                end_date=arbeitstag(self.heute, tag + 2 - daten["tag"]) if art == "commissioning" else None,
                buffer_days=puffer if art == "delivery" else 0,
            )

    def eintrag(self, aktion, **weitere):
        return {
            "action": aktion,
            "actor_id": str(self.konto_admin.id),
            "actor_name": self.konto_admin.display_name,
            "at": timezone.now().isoformat(),
            **weitere,
        }
