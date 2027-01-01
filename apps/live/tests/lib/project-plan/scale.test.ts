/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { getPlanDays, getScale, getWeek, placeMilestones, splitRows } from "@/lib/pdf/project-plan/scale";
import type { TPlanMilestone } from "@/lib/pdf/project-plan/schema";
import { getSamplePlan } from "./sample";

const milestone = (id: string, date: string): TPlanMilestone => ({
  id,
  name: id,
  kind: "standard",
  date,
  end_date: null,
  is_reached: false,
});

describe("getWeek", () => {
  it.each([
    ["2026-12-31", 53],
    ["2027-01-01", 53],
    ["2027-01-04", 1],
    ["2024-12-30", 1],
    ["2027-03-18", 11],
  ])("%s is in week %i", (day, week) => expect(getWeek(day)).toBe(week));
});

describe("getScale", () => {
  it("covers whole months from the first to the last day", () => {
    const scale = getScale(getPlanDays(getSamplePlan()), 700)!;
    expect([scale.from, scale.to]).toEqual(["2026-10-01", "2027-04-30"]);
    expect(scale.months.map(({ day }) => day.slice(0, 7))).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
      "2027-03",
      "2027-04",
    ]);
    expect(scale.at("2026-10-01")).toBe(0);
    expect(scale.after("2027-04-30")).toBeCloseTo(700);
    expect(scale.years.map(({ year }) => year)).toEqual(["2026", "2027"]);
  });

  it("names fewer weeks where there is little room", () => {
    const labeled = (width: number) =>
      getScale(["2026-01-01", "2026-12-31"], width)!.weeks.filter(({ isLabeled }) => isLabeled).length;
    expect(labeled(1000)).toBe(52);
    expect(labeled(300)).toBeLessThan(20);
  });

  it("has nothing to show without a day", () => expect(getScale([], 700)).toBeNull());
});

describe("placeMilestones", () => {
  const scale = getScale(["2027-01-01", "2027-06-30"], 540)!;

  it("keeps the lines of the milestones away from the names of the others", () => {
    const items = ["2027-01-20", "2027-01-22", "2027-02-10", "2027-05-31", "2027-06-04", "2027-06-29"].map((date) =>
      milestone(date, date)
    );
    const width = 90;
    const { placed, lanes } = placeMilestones(items, scale, () => width);
    expect(placed).toHaveLength(items.length);
    expect(lanes).toBeLessThanOrEqual(4);
    const range = ({ x, side }: (typeof placed)[number]) => (side === "right" ? [x, x + width] : [x - width, x]);
    for (const one of placed)
      for (const other of placed.filter((item) => item !== one)) {
        const [from, to] = range(other);
        if (one.lane < other.lane) expect(one.x > from && one.x < to).toBe(false);
        if (one.lane === other.lane) expect(range(one)[0] >= to || range(one)[1] <= from).toBe(true);
      }
    for (const item of placed) expect(range(item)[1]).toBeLessThanOrEqual(scale.width + 5);
  });

  it("leaves names out where there are too many, but never that of the delivery", () => {
    const items = Array.from({ length: 30 }, (_, index) => milestone(`${index}`, `2027-03-${10 + (index % 20)}`));
    const delivery = { ...milestone("delivery", "2027-03-15"), kind: "delivery" as const };
    const { placed, lanes } = placeMilestones([...items, delivery], scale, () => 120);
    expect(placed).toHaveLength(31);
    expect(lanes).toBeLessThanOrEqual(8);
    expect(placed.filter(({ hasName }) => hasName).map(({ id }) => id)).toEqual(["delivery"]);
  });

  it("gives milestones on the same day a line each", () => {
    const items = [milestone("a", "2027-03-01"), milestone("b", "2027-03-01")];
    expect(placeMilestones(items, scale, () => 50).lanes).toBe(2);
  });
});

const row = (isPhase: boolean) => ({ isPhase, height: 10 });

describe("splitRows", () => {
  it("never leaves the name of a phase alone at the end of a page", () => {
    const rows = [row(true), row(false), row(true), row(false)];
    expect(splitRows(rows, 30).map((page) => page.length)).toEqual([2, 2]);
  });

  it("puts every row on exactly one page", () => {
    const rows = Array.from({ length: 200 }, (_, index) => row(index % 20 === 0));
    const pages = splitRows(rows, 300);
    expect(pages.flat()).toEqual(rows);
    for (const page of pages) expect(page.length).toBeLessThanOrEqual(30);
  });
});
