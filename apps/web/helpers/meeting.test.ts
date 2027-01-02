/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import type { TMeeting, TMeetingProblem, TMeetingProject } from "@plane/types";
import { countAll, describeProblem, getFormerDelivery, getProgressStep, isQuiet } from "@/helpers/meeting";

const getProject = (data: Partial<TMeetingProject> = {}): TMeetingProject => ({
  id: "1",
  name: "Container",
  identifier: "CON",
  customer_name: "",
  project_number: "",
  phase_name: "",
  lead_id: null,
  lead_name: "",
  health: { level: "green", reasons: [] },
  progress: 50,
  current_phase_id: null,
  delivery: null,
  changes: null,
  problems: [],
  gaps: { without_people: [], without_dates: [], is_delivery_missing: false },
  upcoming: [],
  decisions: [],
  topics: [],
  note: "",
  note_by: "",
  is_discussed: false,
  ...data,
});

const problem = (data: Partial<TMeetingProblem>): TMeetingProblem => ({
  kind: "task_overdue",
  name: "Welding",
  people: [],
  date: "2027-01-04",
  days: 3,
  is_red: false,
  ...data,
});

const changes = { is_new: false, dates: [], reached: [], finished: [], progress_before: 40, level_before: null };
const decision = {
  issue_id: "i",
  name: "Call",
  people: [],
  date: null,
  is_done: false,
  is_overdue: true,
  is_new: false,
  decided_on: null,
};
const topic = {
  id: "t",
  project_id: null,
  text: "Crane",
  created_by: null,
  created_by_name: "",
  created_at: "",
  is_done: false,
};

describe("describeProblem", () => {
  it("says it in one sentence", () => {
    expect(describeProblem(problem({}))).toBe("Welding: 3 days overdue");
    expect(describeProblem(problem({ kind: "external_overdue", supplier: "Sample Ltd", days: 1 }))).toBe(
      "Welding (Sample Ltd): one day overdue"
    );
    expect(
      describeProblem(problem({ kind: "buffer", name: "Delivery", buffer: { days: 10, start_date: "", used: 6 } }))
    ).toBe("Delivery: 4 of 10 days of buffer left");
  });

  it("names the other task", () => {
    const other = { name: "Painting", date: "2027-01-02" };
    expect(describeProblem(problem({ kind: "task_conflict", waits_for: other }))).toContain("Painting");
    expect(describeProblem(problem({ kind: "external_too_late", follower: other }))).toContain("Painting");
  });
});

describe("what has changed", () => {
  it("knows the progress since the last meeting", () => {
    expect(getProgressStep(getProject({ changes }))).toBe(10);
    expect(getProgressStep(getProject())).toBe(0);
    expect(getProgressStep(getProject({ changes, progress: null }))).toBe(0);
  });

  it("only tells the former date of the delivery itself", () => {
    const delivery = { id: "d", name: "Delivery", date: "2027-02-08", buffer: null };
    const moved = { name: "Delivery", kind: "date" as const, before: "2027-02-01", after: "2027-02-08" };
    expect(getFormerDelivery(getProject({ delivery, changes: { ...changes, dates: [moved] } }))).toBe("2027-02-01");
    const other = { ...moved, name: "Approval", after: "2027-01-08" };
    expect(getFormerDelivery(getProject({ delivery, changes: { ...changes, dates: [other] } }))).toBeNull();
  });
});

describe("isQuiet", () => {
  it("is only true when nobody has to say anything", () => {
    expect(isQuiet(getProject())).toBe(true);
    expect(isQuiet(getProject({ topics: [{ ...topic, is_done: true }] }))).toBe(true);
    for (const data of [
      { problems: [problem({})] },
      { topics: [topic] },
      { decisions: [decision] },
      { health: { level: "yellow" as const, reasons: [] } },
      { gaps: { without_people: [], without_dates: [], is_delivery_missing: true } },
    ])
      expect(isQuiet(getProject(data))).toBe(false);
  });
});

describe("countAll", () => {
  it("counts only what is still open", () => {
    const meeting: TMeeting = {
      number: 1,
      participants: "",
      today: "2027-01-04",
      last: null,
      other_project_count: 0,
      topics: [topic, { ...topic, id: "u", is_done: true }],
      projects: [
        getProject({
          health: { level: "red", reasons: [] },
          problems: [problem({}), problem({})],
          decisions: [decision, { ...decision, is_done: true }],
          topics: [topic],
          is_discussed: true,
        }),
        getProject(),
      ],
    };
    expect(countAll(meeting)).toEqual({
      critical: 1,
      warnings: 0,
      problems: 2,
      decisions: 1,
      lateDecisions: 1,
      topics: 2,
      discussed: 1,
    });
  });
});
