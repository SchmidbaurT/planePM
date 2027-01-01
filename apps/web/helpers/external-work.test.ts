/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { getExternalDue, isOverdue } from "./external-work";

describe("external work", () => {
  it("is due when it should be done or back, whichever is first", () => {
    expect(getExternalDue({ target_date: "2027-03-05", returns_on: "2027-03-03" })).toBe("2027-03-03");
    expect(getExternalDue({ target_date: "2027-03-05", returns_on: null })).toBe("2027-03-05");
    expect(getExternalDue({ target_date: null })).toBeNull();
  });

  it("is overdue from the next day on", () => {
    expect(isOverdue("2027-03-03", "2027-03-04")).toBe(true);
    expect(isOverdue("2027-03-04", "2027-03-04")).toBe(false);
    expect(isOverdue(null, "2027-03-04")).toBe(false);
  });
});
