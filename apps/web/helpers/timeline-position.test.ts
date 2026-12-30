/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { beforeEach, expect, test } from "vitest";
import { getCenter, getScrollLeft, loadTimelinePosition, saveTimelinePosition } from "./timeline-position";

const start = new Date(2026, 5, 1);
const screen = { clientWidth: 1200, sidebarWidth: 360 };

beforeEach(() => window.sessionStorage.clear());

test("returns to the exact spot, also across the change to winter time", () => {
  for (const dayWidth of [60, 20, 5])
    for (const scrollLeft of [0, 37, 4321, 9999]) {
      const center = getCenter(start, { ...screen, scrollLeft, dayWidth });
      expect(getScrollLeft(start, center, { ...screen, dayWidth })).toBeCloseTo(scrollLeft, 5);
    }
});

test("keeps the day in the middle when the scale or the start of the chart changes", () => {
  const center = getCenter(start, { ...screen, scrollLeft: 9000, dayWidth: 60 });
  const otherStart = new Date(2025, 0, 1);
  const scrollLeft = getScrollLeft(otherStart, center, { ...screen, dayWidth: 5 });
  const other = getCenter(otherStart, { ...screen, scrollLeft, dayWidth: 5 });
  expect(other.date).toBe(center.date);
  expect(other.fraction).toBeCloseTo(center.fraction, 5);
});

test("remembers a position per timeline and ignores broken entries", () => {
  const position = { date: "2027-06-15", fraction: 0.5, scrollTop: 200, view: "month" as const };
  saveTimelinePosition("/a/", position);
  expect(loadTimelinePosition("/a/")).toEqual(position);
  expect(loadTimelinePosition("/b/")).toBeUndefined();
  for (const broken of [
    "{",
    "null",
    '{"date":"x","fraction":0,"scrollTop":0,"view":"week"}',
    '{"date":"2027-01-01"}',
  ]) {
    window.sessionStorage.setItem("timeline-position:/a/", broken);
    expect(loadTimelinePosition("/a/")).toBeUndefined();
  }
});
