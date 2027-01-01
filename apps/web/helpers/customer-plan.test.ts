/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { describePlanChange, getPlanError } from "@/helpers/customer-plan";

describe("describePlanChange", () => {
  const change = { name: "Painting", before: "2027-01-15", after: "2027-01-22" };

  it("names what has moved", () => {
    expect(describePlanChange({ ...change, kind: "end" })).toContain("Painting, end:");
    expect(describePlanChange({ ...change, kind: "start" })).toContain("Painting, start:");
    expect(describePlanChange({ ...change, kind: "date" })).toMatch(/^Painting: .+, now .+/);
  });

  it("works where a date was added or taken away", () => {
    expect(describePlanChange({ ...change, kind: "end", before: null })).toContain("–, now");
    expect(describePlanChange({ ...change, kind: "added", before: null })).toBe("Painting: new");
    expect(describePlanChange({ ...change, kind: "removed", after: null })).toBe("Painting: dropped");
  });
});

describe("getPlanError", () => {
  it("says that nothing was released", () => {
    expect(getPlanError({ response: { status: 503 } })).toContain("does not answer");
    for (const failure of [undefined, new Error("x"), { response: { status: 500 } }])
      expect(getPlanError(failure)).toContain("Nothing has been released");
  });
});
