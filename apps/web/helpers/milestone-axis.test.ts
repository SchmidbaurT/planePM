/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import type { TWorkspaceMilestone } from "@/services/project/milestone.service";
import { getAxis, getMonths, getPosition, getWeeks, placeLabels, sortByDelivery } from "./milestone-axis";

describe("time axis of milestones", () => {
  it("has space around all dates and starts on a Monday", () => {
    expect(getAxis(["2027-03-17", "2026-11-17"], "2026-12-30")).toEqual({ start: "2026-11-09", end: "2027-03-31" });
    // Also without any dates it is long enough to be read
    expect(getAxis([], "2026-12-30")).toEqual({ start: "2026-12-21", end: "2027-02-14" });
  });
  it("knows where days, months and weeks are", () => {
    const axis = { start: "2026-12-21", end: "2027-02-14" };
    expect(getPosition(axis, "2026-12-21")).toBeCloseTo(0.5 / 56);
    expect(getPosition(axis, "2027-02-14")).toBeCloseTo(55.5 / 56);
    expect(getMonths(axis)).toEqual(["2026-12-21", "2027-01-01", "2027-02-01"]);
    expect(getWeeks(axis, 800).map(({ week }) => week)).toEqual([52, 53, 1, 2, 3, 4, 5, 6]);
    expect(getWeeks(axis, 200).map(({ week }) => week)).toEqual([52, 1, 3, 5]);
  });
  it("never lets twenty labels touch each other", () => {
    const points = Array.from({ length: 20 }, (_, index) => index * 40);
    const labels = placeLabels(points, 150, 800);
    for (const [index, label] of labels.entries()) {
      expect(label.left + 150).toBeLessThanOrEqual(800);
      for (const other of labels.slice(index + 1))
        if (other.row === label.row) expect(other.left).toBeGreaterThanOrEqual(label.left + 150);
    }
    expect(Math.max(...labels.map(({ row }) => row))).toBeLessThan(8);
  });
  it("sorts projects by their next delivery", () => {
    const project = (id: string, ...items: [string, string, string][]) => ({
      id,
      milestones: items.map(([kind, state, target_date]) => ({ kind, state, target_date }) as TWorkspaceMilestone),
    });
    const projects = [
      project("done", ["delivery", "reached", "2026-01-01"]),
      project("late", ["delivery", "open", "2027-03-01"]),
      project("only visit", ["visit", "open", "2027-01-01"]),
      project("next", ["delivery", "reached", "2026-02-01"], ["delivery", "overdue", "2026-12-01"]),
    ];
    expect(sortByDelivery(projects).map(({ id }) => id)).toEqual(["next", "late", "only visit", "done"]);
  });
});
