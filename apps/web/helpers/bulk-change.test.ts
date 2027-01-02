/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { planDates, shiftDates } from "./bulk-change";

const NONE = new Set<string>();
const issue = (id: string, start_date: string | null, target_date: string | null, state = "open") => ({
  id,
  start_date,
  target_date,
  state,
});
const isClosed = ({ state }: { state: string }) => state === "done";

describe("moving dates by working days", () => {
  it("skips weekends and keeps the length", () => {
    // Thursday to Monday are three working days
    expect(shiftDates({ start_date: "2027-03-04", target_date: "2027-03-08" }, 3, NONE)).toEqual({
      start_date: "2027-03-09",
      target_date: "2027-03-11",
    });
  });
  it("goes back to where it came from", () => {
    expect(shiftDates({ start_date: "2027-03-09", target_date: "2027-03-11" }, -3, NONE)).toEqual({
      start_date: "2027-03-04",
      target_date: "2027-03-08",
    });
  });
  it("skips days off in both directions", () => {
    const daysOff = new Set(["2027-03-26", "2027-03-29"]);
    const moved = { start_date: "2027-03-30", target_date: "2027-03-31" };
    expect(shiftDates({ start_date: "2027-03-24", target_date: "2027-03-25" }, 2, daysOff)).toEqual(moved);
    expect(shiftDates(moved, -2, daysOff)).toEqual({ start_date: "2027-03-24", target_date: "2027-03-25" });
  });
  it("moves a single date", () => {
    expect(shiftDates({ start_date: null, target_date: "2027-03-05" }, 1, NONE)).toEqual({ target_date: "2027-03-08" });
    expect(shiftDates({ start_date: "2027-03-05", target_date: null }, 1, NONE)).toEqual({ start_date: "2027-03-08" });
    expect(shiftDates({ start_date: null, target_date: null }, 1, NONE)).toEqual({});
  });
  it("copes with a weekend as the whole period", () => {
    expect(shiftDates({ start_date: "2027-03-06", target_date: "2027-03-07" }, 1, NONE)).toEqual({
      start_date: "2027-03-08",
      target_date: "2027-03-08",
    });
  });
});

describe("the plan for a selection", () => {
  const issues = [
    issue("a", "2027-03-01", "2027-03-02"),
    issue("b", null, null),
    issue("c", "2027-03-01", "2027-03-02", "done"),
  ];
  it("leaves out what has no dates and what is done", () => {
    const plan = planDates(issues, { shift: 1 }, isClosed, NONE);
    expect(plan).toEqual({
      updates: [{ id: "a", start_date: "2027-03-02", target_date: "2027-03-03" }],
      undated: 1,
      closed: 1,
      reversed: 0,
    });
  });
  it("sets a date for all others, with or without one so far", () => {
    const plan = planDates(issues, { target_date: "2027-03-12" }, isClosed, NONE);
    expect(plan.updates.map(({ id }) => id)).toEqual(["a", "b"]);
    expect(plan.undated).toBe(0);
  });
  it("counts what would start after its end", () => {
    expect(planDates(issues, { start_date: "2027-03-05" }, isClosed, NONE).reversed).toBe(1);
  });
  it("leaves alone what is right already", () => {
    expect(planDates(issues, { start_date: "2027-03-01", target_date: "2027-03-02" }, isClosed, NONE).updates).toEqual([
      { id: "b", start_date: "2027-03-01", target_date: "2027-03-02" },
    ]);
  });
});
