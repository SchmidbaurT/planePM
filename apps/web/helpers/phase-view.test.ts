/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { getMonday, groupIssues, isInPeriod } from "./phase-view";
import type { TPhaseViewIssue } from "./phase-view";

const issue = (id: string, start: string | null, end: string | null, data: Partial<TPhaseViewIssue> = {}) => ({
  id,
  project_id: "p1",
  start_date: start,
  target_date: end,
  assignee_ids: [],
  sequence_id: 1,
  ...data,
});
// A Wednesday
const today = "2026-12-30";

describe("periods of a phase page", () => {
  it.each([
    ["2026-12-28", "2026-12-28"],
    ["2027-01-03", "2026-12-28"],
    ["2027-01-04", "2027-01-04"],
  ])("the week of %s begins on %s", (day, monday) => expect(getMonday(day)).toBe(monday));

  it.each([
    ["ends today", "2026-12-20", "2026-12-30", [false, true, false]],
    ["ended yesterday", "2026-12-20", "2026-12-29", [true, true, false]],
    ["ended last week", "2026-12-20", "2026-12-27", [true, false, false]],
    ["runs through both weeks", "2026-12-20", "2027-02-01", [false, true, true]],
    ["begins on Sunday", "2027-01-03", null, [false, true, false]],
    ["begins next Monday", "2027-01-04", "2027-01-20", [false, false, true]],
    ["has no dates", null, null, [false, false, false]],
  ])("%s", (_, start, end, expected) => {
    const item = issue("a", start, end);
    expect((["overdue", "this_week", "next_week"] as const).map((period) => isInPeriod(item, period, today))).toEqual(
      expected
    );
    expect(isInPeriod(item, "all", today)).toBe(true);
  });
});

describe("groups of a phase page", () => {
  const names: Record<string, string> = { u1: "Zoe", u2: "anna" };
  const issues = [
    issue("late", null, null, { assignee_ids: ["u1"] }),
    issue("second", null, "2027-02-01", { project_id: "p2" }),
    issue("first", null, "2027-01-05", { assignee_ids: ["u1", "u2"] }),
  ];
  const ids = (grouping: "project" | "person" | "due" | "none") =>
    groupIssues(issues, grouping, (key) => names[key] ?? key).map((group) =>
      [group.key].concat(group.issues.map(({ id }) => id))
    );

  it("puts the project with the first due date first", () =>
    expect(ids("project")).toEqual([
      ["p1", "first", "late"],
      ["p2", "second"],
    ]));
  it("lists a shared work item for each person, by name", () =>
    expect(ids("person")).toEqual([
      ["u2", "first"],
      ["u1", "first", "late"],
      ["none", "second"],
    ]));
  it("goes by the week it is due", () =>
    expect(ids("due")).toEqual([
      ["2027-01-04", "first"],
      ["2027-02-01", "second"],
      ["none", "late"],
    ]));
  it("is one list without grouping", () => expect(ids("none")).toEqual([["all", "first", "second", "late"]]));
});
