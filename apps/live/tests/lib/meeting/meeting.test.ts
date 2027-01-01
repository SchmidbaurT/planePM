/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { PDFParse } from "pdf-parse";
import { describe, expect, it } from "vitest";
import { meetingSchema, renderMeeting } from "@/lib/pdf/meeting";
import type { TMeeting, TMeetingProblem, TMeetingProject } from "@/lib/pdf/meeting/schema";

const problem = (data: Partial<TMeetingProblem>): TMeetingProblem => ({
  kind: "task_overdue",
  name: "Grundieren",
  people: ["Erika Muster"],
  date: "2027-01-04",
  days: 3,
  is_red: false,
  supplier: null,
  follower: null,
  waits_for: null,
  buffer: null,
  reason: null,
  ...data,
});

const getProject = (data: Partial<TMeetingProject> = {}): TMeetingProject => ({
  name: "Technikcontainer Musterwerk",
  customer_name: "Beispiel Energie AG",
  project_number: "P00-000001",
  phase_name: "Lackieren",
  lead_name: "Erika Muster",
  progress: 62,
  level: "red",
  delivery: { date: "2027-02-08", buffer: { days: 10, used: 6 } },
  changes: {
    is_new: false,
    dates: [{ name: "Liefertermin", kind: "date", before: "2027-02-01", after: "2027-02-08" }],
    reached: [],
    finished: ["Schweißen"],
    progress_before: 50,
  },
  problems: [
    problem({}),
    problem({ kind: "buffer", name: "Liefertermin", buffer: { days: 1, used: 1 } }),
    problem({
      kind: "external_too_late",
      name: "Verzinken",
      supplier: "Muster GmbH",
      follower: { name: "Montage", date: "2027-01-05" },
    }),
  ],
  gaps: { without_people: ["Prüfung"], without_dates: [], is_delivery_missing: false },
  upcoming: [{ kind: "task_starts", name: "Montage", date: "2027-01-05", end_date: null, people: [], supplier: null }],
  decisions: [
    { name: "Nachfragen", people: ["Max Muster"], date: "2027-01-03", is_done: false, is_overdue: true, is_new: false },
  ],
  topics: [{ text: "Kran", created_by_name: "Max Muster", is_done: true }],
  note: "Läuft gut.",
  is_discussed: true,
  ...data,
});

const getMeeting = (data: Partial<TMeeting> = {}): TMeeting => ({
  is_minutes: true,
  number: 2,
  date: "2027-01-07",
  last_date: "2026-12-28",
  participants: "Erika Muster, Max Muster",
  closed_by_name: "Erika Muster",
  created: { date: "2027-01-07", time: "09:30" },
  topics: [{ text: "Urlaub", created_by_name: "Erika Muster", is_done: false }],
  projects: [getProject()],
  ...data,
});

const read = async (meeting: TMeeting) => {
  const parser = new PDFParse(new Uint8Array(await renderMeeting(meetingSchema.parse(meeting))));
  const { pages } = await parser.getText();
  await parser.destroy();
  return pages.map(({ text }) => text.replace(/\s+/g, " "));
};

describe("the minutes of a meeting", () => {
  it("say everything in words", async () => {
    const [page] = await read(getMeeting());
    for (const text of [
      "Besprechungsprotokoll",
      "KW 1, 07.01.2027, intern",
      "62 % (+12)",
      "(vorher 01.02.2027)",
      "„Grundieren“ ist seit 3 Tagen überfällig",
      "noch 0 von 1 Tag",
      "Fremdarbeit „Verzinken“ (Muster GmbH)",
      "Beginnt bald, aber niemand ist zuständig: Prüfung",
      "Nachfragen (überfällig)",
      "Kran (erledigt)",
      "Läuft gut.",
      "Urlaub",
    ])
      expect(page).toContain(text);
  });

  it("are called a handout before", async () => {
    const [page] = await read(getMeeting({ is_minutes: false, closed_by_name: "" }));
    expect(page).toContain("Besprechungsunterlage");
    expect(page).not.toContain("Abgeschlossen von");
  });

  it("only have a line for a project without anything special", async () => {
    const empty = { problems: [], decisions: [], topics: [], note: "", changes: null, upcoming: [] };
    const gaps = { without_people: [], without_dates: [], is_delivery_missing: false };
    const [page] = await read(getMeeting({ projects: [getProject({ ...empty, gaps })] }));
    expect(page.match(/Technikcontainer/g)).toHaveLength(1);
  });

  it("work for 40 projects and for none", async () => {
    const projects = Array.from({ length: 40 }, (_, index) => getProject({ name: `Projekt ${index}` }));
    const pages = await read(getMeeting({ projects }));
    expect(pages.length).toBeGreaterThan(8);
    expect(pages.join(" ")).toContain("Projekt 39");
    expect(await read(getMeeting({ projects: [], topics: [] }))).toHaveLength(1);
  }, 20_000);

  it("refuse what they do not know", () => {
    expect(meetingSchema.safeParse({ ...getMeeting(), secret: 1 }).success).toBe(false);
  });
});
