/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import type { TPhase, TProjectPhase } from "@plane/types";
import { getMovedAlong, getPhaseSummary, getPlanRows } from "./phase-plan";
import type { TPlanIssue } from "./phase-plan";
import { getWorkdaysBetween } from "./work-calendar";

// The 1st of March 2027 is a Monday
const day = (number: number) => `2027-03-${String(number).padStart(2, "0")}`;
const issue = (id: string, start: number | null, end: number | null, rest: Partial<TPlanIssue> = {}): TPlanIssue => ({
  id,
  parent_id: null,
  phase_id: "welding",
  start_date: start === null ? null : day(start),
  target_date: end === null ? null : day(end),
  sort_order: 1,
  sequence_id: 1,
  progress: 0,
  group: "unstarted",
  ...rest,
});
const done = { group: "completed" as const, progress: 100 };

describe("working days between two dates", () => {
  it.each([
    [1, 1, 0],
    [1, 3, 2],
    [5, 8, 1],
    [5, 7, 0],
    [1, 15, 10],
    [8, 5, -1],
    [6, 9, 2],
  ])("from the %s. to the %s.: %s", (from, to, expected) => {
    expect(getWorkdaysBetween(day(from), day(to))).toBe(expected + 0);
  });
});

describe("summary of a phase", () => {
  it("covers its work items and weighs their progress by duration", () => {
    const issues = [issue("a", 1, 9, done), issue("b", 10, 10)];
    expect(getPhaseSummary(issues, undefined, day(10))).toMatchObject({
      start_date: day(1),
      end_date: day(10),
      progress: 90,
      total: 2,
      state: "running",
    });
  });
  it("counts parts only once, through their parent", () => {
    const issues = [
      issue("a", 1, 10, { progress: 50, group: "started" }),
      issue("part", 1, 5, { ...done, parent_id: "a" }),
      issue("b", 1, 10),
    ];
    expect(getPhaseSummary(issues, undefined, day(2)).progress).toBe(25);
  });
  it("counts a part whose parent is in another phase", () => {
    expect(
      getPhaseSummary([issue("part", 1, 5, { ...done, parent_id: "elsewhere" })], undefined, day(2)).progress
    ).toBe(100);
  });
  it("never shows 100 while something is open", () => {
    const issues = [issue("a", 1, 31, done), ...Array.from({ length: 9 }, (_, i) => issue(`d${i}`, 1, 31, done))];
    expect(getPhaseSummary([...issues, issue("z", 1, 1, { progress: 95 })], undefined, day(1)).progress).toBe(99);
  });
  it("leaves out what was cancelled", () => {
    expect(getPhaseSummary([issue("a", 1, 2, { group: "cancelled" })], undefined, day(9)).state).toBe("empty");
  });
  it.each([
    ["planned", [issue("a", 5, 9)], undefined, 5],
    ["late", [issue("a", 5, 9)], undefined, 8],
    ["running", [issue("a", 5, 9, { group: "started" })], undefined, 9],
    ["late", [issue("a", 5, 9, { group: "started" })], undefined, 10],
    ["late", [issue("a", 5, 9, { group: "started" })], { start_date: null, end_date: day(8) }, 9],
    ["done", [issue("a", 5, 9, done)], undefined, 30],
    ["planned", [issue("a", null, null)], undefined, 30],
  ] as const)("is %s", (state, issues, plan, today) => {
    expect(getPhaseSummary([...issues], plan, day(today)).state).toBe(state);
  });
  it("says by how many working days the end differs from what was agreed", () => {
    const plan = { start_date: day(1), end_date: day(5) };
    expect(getPhaseSummary([issue("a", 1, 9)], plan, day(1)).deviation).toBe(2);
    expect(getPhaseSummary([issue("a", 1, 3)], plan, day(1)).deviation).toBe(-2);
  });
});

const phase = (id: string, rest: Partial<TPhase> = {}): TPhase => ({
  id,
  name: id,
  short_name: id.slice(0, 2),
  color: "#000000",
  sort_order: 1,
  is_active: true,
  ...rest,
});
const notNeeded = (phase_id: string): TProjectPhase => ({
  phase_id,
  start_date: null,
  end_date: null,
  owner_id: null,
  is_needed: false,
});

describe("rows of the plan", () => {
  const phases = [phase("design"), phase("welding"), phase("old", { is_active: false }), phase("painting")];
  it("shows every active phase without any setup", () => {
    const { rows, hidden } = getPlanRows(phases, {}, [], new Set());
    expect(rows.map(({ id }) => id)).toEqual(["phase:design", "phase:welding", "phase:painting"]);
    expect(hidden).toEqual([]);
  });
  it("hides a phase that is not needed, but never its work items", () => {
    const plans = { welding: notNeeded("welding"), painting: notNeeded("painting") };
    const { rows, hidden } = getPlanRows(phases, plans, [issue("a", 1, 2)], new Set());
    expect(rows.map(({ id }) => id)).toEqual(["phase:design", "phase:welding"]);
    expect(hidden.map(({ id }) => id)).toEqual(["painting"]);
  });
  it("puts work items below their phase, parts below their parent", () => {
    const issues = [
      issue("part", 1, 1, { parent_id: "a", sort_order: 1 }),
      issue("a", 1, 2, { sort_order: 2 }),
      issue("else", 1, 1, { parent_id: "a", phase_id: "painting" }),
      issue("spare", 1, 1, { phase_id: null }),
      issue("used", 1, 1, { phase_id: "old" }),
    ];
    const open = new Set(["phase:welding", "a", "phase:painting", "phase:none"]);
    expect(getPlanRows(phases, {}, issues, open).rows.map(({ id, depth }) => `${id} ${depth}`)).toEqual([
      "phase:design 0",
      "phase:welding 0",
      "a 1",
      "part 2",
      "phase:old 0",
      "phase:painting 0",
      "else 1",
      "phase:none 0",
      "spare 1",
    ]);
  });
  it("moves the parts of the same phase along, the others stay", () => {
    const issues = [
      issue("a", 1, 2),
      issue("part", 1, 1, { parent_id: "a" }),
      issue("deep", 1, 1, { parent_id: "part" }),
      issue("else", 1, 1, { parent_id: "a", phase_id: "painting" }),
    ];
    expect(getMovedAlong("a", issues)).toEqual(["a", "part", "deep"]);
  });
});
