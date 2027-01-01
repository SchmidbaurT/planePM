/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TProjectPlan } from "@/lib/pdf/project-plan";

const PHASES: [string, string, string, string, number][] = [
  ["Konstruktion", "#3E63DD", "2026-10-05", "2026-11-13", 100],
  ["Arbeitsvorbereitung", "#0C8599", "2026-11-09", "2026-11-27", 100],
  ["Zuschnitt und Kanten", "#2B8A3E", "2026-11-30", "2026-12-18", 100],
  ["Schweißen", "#E8590C", "2026-12-14", "2027-01-22", 45],
  ["Oberfläche", "#9C36B5", "2027-01-25", "2027-02-05", 0],
  ["Montage", "#C2255C", "2027-02-08", "2027-03-05", 0],
  ["Prüfung und Versand", "#495057", "2027-03-08", "2027-03-18", 0],
];

/** A plan as the API sends it. The project, the customer and all numbers are invented. */
export const getSamplePlan = (tasksPerPhase = 0, document: Partial<TProjectPlan["document"]> = {}): TProjectPlan => ({
  document: {
    id: "TP-P00-000001",
    revision: "B",
    date: "2027-01-01",
    time: "19:30",
    timezone: "MEZ",
    language: "de",
    page_size: "A4",
    company_line: "Muster Anlagenbau GmbH, Musterstraße 1, 12345 Musterstadt, www.example.com",
    ...document,
  },
  options: { shows_progress: true },
  project: {
    name: "Technikcontainer Musterwerk Süd",
    number_switchgear: "P00-000001",
    number_systems: "P00-000002",
    kind: "container",
    corrosion: "C4 hoch",
    color_ral: "7035",
    approved_on: "2026-11-12",
    lead: "Erika Mustermann",
    progress: 52,
  },
  customer: { name: "Beispiel Energie AG", logo: null },
  phases: PHASES.map(([name, color, start, end, progress], index) => ({
    id: `phase-${index}`,
    name,
    color,
    start,
    end,
    progress,
    state: progress === 100 ? "done" : progress > 0 ? "running" : "planned",
  })),
  tasks: PHASES.flatMap(([name, , start, end, progress], index) =>
    Array.from({ length: tasksPerPhase }, (_, task) => ({
      phase_id: `phase-${index}`,
      number: `${index + 1}.${task + 1}`,
      name: `${name}, Abschnitt ${task + 1}`,
      level: 1,
      start,
      end,
      progress,
      state: progress === 100 ? ("done" as const) : progress > 0 ? ("running" as const) : ("planned" as const),
    }))
  ),
  milestones: [
    ["Zeichnungsfreigabe", "standard", "2026-11-12", true],
    ["Rohbau fertig", "standard", "2027-01-22", false],
    ["Werksabnahme beim Hersteller", "visit", "2027-03-11", false],
    ["Liefertermin", "delivery", "2027-03-18", false],
    ["Inbetriebnahme", "commissioning", "2027-04-12", false],
  ].map(([name, kind, date, is_reached], index) => ({
    id: `milestone-${index}`,
    name,
    kind,
    date,
    end_date: null,
    is_reached,
  })) as TProjectPlan["milestones"],
  revisions: [
    {
      revision: "B",
      date: "2027-01-01",
      reason: "Farbe wurde später freigegeben",
      changes: [
        { name: "Oberfläche", kind: "end", before: "2027-01-29", after: "2027-02-05" },
        { name: "Liefertermin", kind: "date", before: "2027-03-11", after: "2027-03-18" },
        { name: "Werksabnahme beim Hersteller", kind: "added", before: null, after: "2027-03-11" },
      ],
    },
    { revision: "A", date: "2026-11-16", reason: "", changes: [] },
  ],
});
