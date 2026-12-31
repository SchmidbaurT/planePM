/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import { describe, expect, it, vi } from "vitest";
import type { TTimelineRelation } from "@plane/types";
import { describeRelationConflict, getDependencyPath, getRelationGroup } from "./timeline-dependencies";

vi.mock("@plane/i18n", () => ({
  localText: (text: string, params: Record<string, string | number>) =>
    text.replaceAll(/\{(\w+)\}/g, (_, key: string) => String(params[key])),
}));

const size = { rowHeight: 40, barHeight: 30 };
const points = (path: string | undefined) =>
  (path?.match(/-?[\d.]+ -?[\d.]+/g) ?? []).map((pair) => pair.split(" ").map(Number));

describe("lines between dependent work items", () => {
  it("never runs backwards when the successor starts right after", () => {
    const path = getDependencyPath(
      "finish_to_start",
      { row: 0, left: 0, right: 100 },
      { row: 1, left: 100, right: 200 },
      size
    );
    const xs = points(path).map(([x]) => x);
    expect(xs).toEqual(sortBy(xs));
    // into the top edge of the bar below
    expect(points(path).at(-1)).toEqual([110, 45]);
  });
  it("enters from below when the successor is further up", () => {
    const path = getDependencyPath(
      "finish_to_start",
      { row: 2, left: 0, right: 100 },
      { row: 0, left: 150, right: 200 },
      size
    );
    expect(points(path).at(-1)).toEqual([160, 35]);
  });
  it("goes back through the gap between the rows for a conflict", () => {
    const path = getDependencyPath(
      "finish_to_start",
      { row: 0, left: 0, right: 100 },
      { row: 2, left: 40, right: 200 },
      size
    );
    expect(path).toContain("80");
    expect(points(path).at(-1)).toEqual([50, 85]);
  });
  it("stays outside of the bars for start-start and finish-finish", () => {
    const bars = [
      { row: 0, left: 50, right: 100 },
      { row: 1, left: 60, right: 140 },
    ] as const;
    expect(Math.min(...points(getDependencyPath("start_before", ...bars, size)).map(([x]) => x))).toBe(40);
    expect(Math.max(...points(getDependencyPath("finish_before", ...bars, size)).map(([x]) => x))).toBe(150);
  });
  it("leaves the bar of a parent where the work item ends", () => {
    const path = getDependencyPath(
      "finish_to_start",
      { row: 0, left: 0, right: 60, isInsideOther: true },
      { row: 1, left: 20, right: 90 },
      size
    );
    expect(points(path)[0]).toEqual([60, 35]);
  });
  it("draws nothing within a row or without a position", () => {
    expect(
      getDependencyPath("finish_to_start", { row: 1, left: 0, right: 1 }, { row: 1, left: 0, right: 1 }, size)
    ).toBeUndefined();
    expect(
      getDependencyPath("finish_to_start", { row: 1, left: 0, right: Number.NaN }, { row: 2, left: 0, right: 1 }, size)
    ).toBeUndefined();
  });
});

const relation: TTimelineRelation = {
  id: "1",
  relation_type: "finish_to_start",
  source_id: "a",
  source_name: "Painting",
  source_project_id: "p",
  target_id: "b",
  target_name: "Assembly",
  target_project_id: "p",
  source_date: "2027-03-31",
  target_date: "2027-03-26",
  date_conflict: true,
  is_assessable: true,
  is_blocking: false,
  buffer_days: 0,
  source_date_with_buffer: null,
  is_active: true,
};

describe("overview of the dependencies", () => {
  it("puts every relation into one group", () => {
    expect(getRelationGroup(relation)).toBe("conflict");
    expect(getRelationGroup({ ...relation, relation_type: "blocked_by", is_blocking: true })).toBe("blocked");
    expect(getRelationGroup({ ...relation, date_conflict: false })).toBe("planned");
    expect(getRelationGroup({ ...relation, date_conflict: false, is_active: false })).toBe("done");
  });
  it("names the days, also over the change to summer time", () => {
    expect(describeRelationConflict(relation)).toBe("Starts 5 days before the end of “Painting”.");
    expect(describeRelationConflict({ ...relation, target_date: "2027-03-30" }, true)).toBe(
      "“Assembly” starts one day before the end of “Painting”."
    );
    expect(describeRelationConflict({ ...relation, target_date: "2027-03-31" })).toBe(
      "Starts on the day on which “Painting” ends."
    );
  });
  it("speaks of the buffer only when the order itself is right", () => {
    const buffered = { ...relation, buffer_days: 2, source_date: "2027-03-23" };
    expect(describeRelationConflict(buffered)).toBe("There are fewer than the 2 planned buffer days after “Painting”.");
    expect(describeRelationConflict({ ...buffered, buffer_days: 1 }, true)).toBe(
      "Between “Painting” and “Assembly” there is less than the planned buffer of one day."
    );
    expect(describeRelationConflict({ ...buffered, target_date: "2027-03-22" })).toBe(
      "Starts one day before the end of “Painting”."
    );
  });
});
