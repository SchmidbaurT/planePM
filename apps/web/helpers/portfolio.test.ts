/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { getPhaseSegments } from "./portfolio";

const phase = (phase_id: string, start_date: string | null, end_date: string | null, progress: number | null = 0) => ({
  phase_id,
  start_date,
  end_date,
  progress,
});

describe("phases in the bar of a project", () => {
  it("puts them one after the other and leaves out what has no dates", () => {
    expect(
      getPhaseSegments([
        phase("design", "2027-01-01", "2027-01-10", 100),
        phase("none", null, null),
        phase("production", "2027-01-15", "2027-01-24", 50),
      ])
    ).toEqual([
      { phase_id: "design", start: "2027-01-01", end: "2027-01-10", done: 100 },
      { phase_id: "production", start: "2027-01-15", end: "2027-01-24", done: 50 },
    ]);
  });
  it("shows what has begun last where they overlap", () => {
    const segments = getPhaseSegments([
      phase("purchase", "2027-01-01", "2027-01-20", 50),
      phase("preparation", "2027-01-05", "2027-01-09", 100),
      phase("production", "2027-01-18", "2027-01-30"),
    ]);
    expect(segments).toEqual([
      { phase_id: "purchase", start: "2027-01-01", end: "2027-01-04", done: 100 },
      { phase_id: "preparation", start: "2027-01-05", end: "2027-01-09", done: 100 },
      // Ten of twenty days are done, that is one of these eight
      { phase_id: "purchase", start: "2027-01-10", end: "2027-01-17", done: 13 },
      { phase_id: "production", start: "2027-01-18", end: "2027-01-30", done: 0 },
    ]);
  });
  it("takes the later phase when two begin on the same day", () => {
    expect(
      getPhaseSegments([phase("a", "2027-01-01", "2027-01-05"), phase("b", "2027-01-01", "2027-01-03")]).map(
        ({ phase_id, end }) => [phase_id, end]
      )
    ).toEqual([
      ["b", "2027-01-03"],
      ["a", "2027-01-05"],
    ]);
    expect(getPhaseSegments([])).toEqual([]);
  });
});
