/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TProjectPlan } from "./schema";

type TLanguage = TProjectPlan["document"]["language"];

const de = {
  title: "Projektterminplan",
  document: "Dokument",
  revision: "Revision",
  draft: "Entwurf",
  as_of: "Stand",
  page: (page: number, total: number) => `Seite ${page} von ${total}`,
  created: "Erstellt",
  clock: "Uhr",
  number_switchgear: "Projektnummer Schaltanlagen",
  number_systems: "Projektnummer Systemtechnik",
  kind: "Projektart",
  corrosion: "Korrosionsschutz",
  color: "Farbe",
  approval: "Freigabe Kunde",
  approved_on: (day: string) => `erteilt am ${day}`,
  not_approved: "noch offen",
  lead: "Projektleitung",
  progress: "Fortschritt gesamt",
  status: "Projektstand",
  next: "Als Nächstes",
  current: "Aktuell in Arbeit",
  not_started: "Noch nicht begonnen",
  finished: "Abgeschlossen",
  next_dates: "Nächste Termine",
  no_dates: "Zurzeit stehen keine weiteren Termine fest.",
  phases: "Stufen",
  schedule: "Terminplan",
  dates: "Terminliste",
  milestones: "Meilensteine",
  name: "Bezeichnung",
  start: "Beginn",
  end: "Ende",
  date: "Termin",
  week: "KW",
  state: "Status",
  done: "abgeschlossen",
  running: "in Arbeit",
  planned: "geplant",
  reached: "erreicht",
  open: "offen",
  without_phase: "Weitere Aufgaben",
  continued: "Fortsetzung",
  history: "Änderungen",
  reason: "Anlass",
  changes: "Geänderte Termine",
  no_changes: "Keine Termine geändert",
  first_issue: "Erste Ausgabe",
  moved: (before: string, after: string) => `${before}, jetzt ${after}`,
  added: "neu",
  removed: "entfallen",
  legend_done: "erledigt",
  legend_open: "geplant",
  legend_bar: "Zeitraum",
  legend_milestone: "Meilenstein",
  legend_reached: "erreicht",
  legend_delivery: "Liefertermin",
  kinds: { container: "Container", crane_cabin: "Krankabine", cabinet: "Schaltschrank", other: "" },
};

const en: typeof de = {
  title: "Project schedule",
  document: "Document",
  revision: "Revision",
  draft: "Draft",
  as_of: "As of",
  page: (page, total) => `Page ${page} of ${total}`,
  created: "Created",
  clock: "",
  number_switchgear: "Project number switchgear",
  number_systems: "Project number steel construction",
  kind: "Type of project",
  corrosion: "Corrosion protection",
  color: "Colour",
  approval: "Customer approval",
  approved_on: (day) => `given on ${day}`,
  not_approved: "pending",
  lead: "Project manager",
  progress: "Overall progress",
  status: "Status",
  next: "Coming up",
  current: "In progress",
  not_started: "Not started yet",
  finished: "Completed",
  next_dates: "Next dates",
  no_dates: "No further dates have been set yet.",
  phases: "Phases",
  schedule: "Schedule",
  dates: "List of dates",
  milestones: "Milestones",
  name: "Description",
  start: "Start",
  end: "End",
  date: "Date",
  week: "Week",
  state: "Status",
  done: "completed",
  running: "in progress",
  planned: "planned",
  reached: "reached",
  open: "open",
  without_phase: "Other tasks",
  continued: "continued",
  history: "Changes",
  reason: "Reason",
  changes: "Changed dates",
  no_changes: "No dates changed",
  first_issue: "First issue",
  moved: (before, after) => `${before}, now ${after}`,
  added: "new",
  removed: "dropped",
  legend_done: "done",
  legend_open: "planned",
  legend_bar: "Period",
  legend_milestone: "Milestone",
  legend_reached: "reached",
  legend_delivery: "Delivery",
  kinds: { container: "Container", crane_cabin: "Crane cabin", cabinet: "Control cabinet", other: "" },
};

const LABELS = { de, en };
export type TLabels = typeof de;
export const getLabels = (language: TLanguage): TLabels => LABELS[language];

const LOCALE = { de: "de-DE", en: "en-GB" };

export const getFormat = (language: TLanguage) => {
  const format = (options: Intl.DateTimeFormatOptions) => {
    const formatter = new Intl.DateTimeFormat(LOCALE[language], { ...options, timeZone: "UTC" });
    return (day: string) => formatter.format(new Date(`${day}T00:00:00Z`));
  };
  return {
    day: format({ day: "2-digit", month: "2-digit", year: "numeric" }),
    shortDay: format({ day: "2-digit", month: "2-digit" }),
    month: format({ month: "long" }),
    shortMonth: format({ month: "short" }),
  };
};
export type TFormat = ReturnType<typeof getFormat>;
