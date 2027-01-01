/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it, vi } from "vitest";
import {
  describeDeliveryBuffer,
  getBufferLevel,
  getCountdown,
  getNextDeadlines,
  getShortCountdown,
  getUrgency,
  getWeekLabel,
} from "./deadline";

vi.mock("@plane/i18n", () => ({
  localText: (text: string, params: Record<string, string | number> = {}) =>
    text.replaceAll(/\{(\w+)\}/g, (_, key: string) => String(params[key])),
}));

const delivery = { kind: "delivery" as const, target_date: "2027-02-24", end_date: null, completed_at: null };
const commissioning = {
  ...delivery,
  kind: "commissioning" as const,
  target_date: "2027-03-01",
  end_date: "2027-03-03",
};

describe("time until a deadline", () => {
  it.each([
    ["2027-02-01", "Delivery in 23 days", "calm"],
    ["2027-02-10", "Delivery in 14 days", "soon"],
    ["2027-02-23", "Delivery tomorrow", "soon"],
    ["2027-02-24", "Delivery today", "soon"],
    ["2027-02-25", "Delivery one day overdue", "overdue"],
    ["2027-03-01", "Delivery 5 days overdue", "overdue"],
  ])("on %s: %s", (today, text, urgency) => {
    expect(getCountdown(delivery, today)).toBe(text);
    expect(getUrgency(delivery, today)).toBe(urgency);
  });
  it("is in progress until the last day", () => {
    expect(getCountdown(commissioning, "2027-03-03")).toBe("Commissioning in progress");
    expect(getUrgency(commissioning, "2027-03-03")).toBe("soon");
    expect(getCountdown(commissioning, "2027-03-04")).toBe("Commissioning one day overdue");
  });
  it("has a short form and the calendar week", () => {
    expect(getShortCountdown(delivery, "2027-02-01")).toBe("23 days");
    expect(getShortCountdown(delivery, "2027-02-23")).toBe("1 day");
    expect(getShortCountdown(delivery, "2027-02-24")).toBe("today");
    expect(getWeekLabel(delivery)).toBe("(CW 8)");
    // Belongs to the last week of the year before
    expect(getWeekLabel({ ...delivery, target_date: "2027-01-01" })).toBe("(CW 53)");
  });
  it("takes the next open one of each kind", () => {
    const later = { ...delivery, target_date: "2027-05-01" };
    const reached = { ...delivery, target_date: "2027-01-01", completed_at: "2027-01-01T10:00:00Z" };
    expect(
      getNextDeadlines([later, commissioning, reached, delivery, { ...delivery, kind: "visit" as const }])
    ).toEqual([delivery, commissioning]);
  });
});

describe("buffer before a delivery", () => {
  it.each([
    [null, "enough", "Buffer: 10 days, no linked tasks"],
    [0, "enough", "Buffer: 10 days, all free"],
    [5, "enough", "Buffer: 10 days, 5 used"],
    [6, "low", "Buffer: 10 days, 6 used"],
    [10, "empty", "Buffer: 10 days, used up"],
  ])("with %s days used", (used, level, text) => {
    expect(getBufferLevel({ days: 10, used })).toBe(level);
    expect(describeDeliveryBuffer({ days: 10, used })).toBe(text);
  });
});
