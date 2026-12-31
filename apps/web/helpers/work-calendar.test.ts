/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import { describe, expect, it } from "vitest";
import type { TWorkCalendar } from "@plane/types";
import { addWorkdays, getCalendarDays, getCalendarHints, getWorkdaysBetween } from "./work-calendar";

const calendar: TWorkCalendar = {
  holidays: [
    { key: "good_friday", name: "Karfreitag", is_active: true, dates: ["2026-04-03", "2027-03-26"] },
    { key: "epiphany", name: "Heilige Drei Könige", is_active: false, dates: ["2027-01-06"] },
    { key: "assumption", name: "Mariä Himmelfahrt", is_active: true, dates: ["2027-08-15"] },
  ],
  entries: [
    { id: "1", name: "Betriebsurlaub", start_date: "2027-08-09", end_date: "2027-08-20", is_day_off: false },
    { id: "2", name: "Brückentag", start_date: "2027-05-07", end_date: "2027-05-07", is_day_off: true },
  ],
};
const days = getCalendarDays(calendar);

describe("days of the calendar", () => {
  it("takes only what is switched on as a day off", () => {
    expect(sortBy([...days.daysOff])).toEqual(["2026-04-03", "2027-03-26", "2027-05-07", "2027-08-15"]);
    expect(days.holidays.get("2027-03-26")).toBe("Karfreitag");
  });
});

describe("working days between two dates", () => {
  it.each([
    ["2027-03-25", "2027-03-29", 1],
    ["2027-03-29", "2027-03-25", -1],
    ["2027-05-03", "2027-05-10", 4],
    // A holiday on a Sunday takes nothing away, a hint does not either
    ["2027-08-09", "2027-08-23", 10],
    ["2027-01-05", "2027-01-07", 2],
  ])("%s to %s are %i", (from, to, count) => {
    expect(getWorkdaysBetween(from, to, days.daysOff)).toBe(count);
  });
});

describe("hints for the dates of a work item", () => {
  it("names the company vacation and holidays at either end", () => {
    expect(getCalendarHints("2027-08-01", "2027-08-09", days)).toHaveLength(1);
    expect(getCalendarHints("2027-03-26", "2027-08-15", days)).toHaveLength(4);
    expect(getCalendarHints("2027-03-26", "2027-03-26", days)).toHaveLength(1);
  });
  it("has nothing to say otherwise", () => {
    expect(getCalendarHints("2027-08-21", "2027-08-30", days)).toEqual([]);
    expect(getCalendarHints(null, null, days)).toEqual([]);
    expect(getCalendarHints(null, "2027-08-10", days)).toHaveLength(1);
  });
});

describe("adding working days", () => {
  it("skips weekends and holidays, also over the turn of the year", () => {
    expect(addWorkdays("2027-03-05", 1)).toBe("2027-03-08");
    expect(addWorkdays("2026-12-30", 3, new Set(["2027-01-01"]))).toBe("2027-01-05");
    expect(addWorkdays("2027-03-06", 0)).toBe("2027-03-06");
  });
});
