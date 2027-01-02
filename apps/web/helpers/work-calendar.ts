/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { localText } from "@plane/i18n";
import type { TCalendarEntry, TWorkCalendar } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";

export type TCalendarDays = {
  /** The name of the holiday on each day that is one */
  holidays: Map<string, string>;
  entries: TCalendarEntry[];
  /** Days that planning skips, apart from weekends */
  daysOff: Set<string>;
};

export const EMPTY_CALENDAR: TCalendarDays = { holidays: new Map(), entries: [], daysOff: new Set() };

const DAY = 24 * 60 * 60 * 1000;
const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: string, count: number) => new Date(toTime(date) + count * DAY).toISOString().slice(0, 10);

export const isWeekend = (date: string) => [0, 6].includes(new Date(toTime(date)).getUTCDay());

export const getCalendarDays = ({ holidays, entries }: TWorkCalendar): TCalendarDays => {
  const names = new Map(
    holidays
      .filter(({ is_active }) => is_active)
      .flatMap(({ name, dates }) => dates.map((date) => [date, name] as const))
  );
  const daysOff = new Set(names.keys());
  for (const { start_date, end_date, is_day_off } of entries)
    if (is_day_off) for (let date = start_date; date <= end_date; date = addDays(date, 1)) daysOff.add(date);
  return { holidays: names, entries, daysOff };
};

/** The day after which so many working days have passed, or before it if the count is negative */
export const addWorkdays = (date: string, count: number, daysOff: Set<string> = EMPTY_CALENDAR.daysOff): string => {
  let day = date;
  for (let left = Math.abs(count); left > 0; ) {
    day = addDays(day, Math.sign(count));
    if (!isWeekend(day) && !daysOff.has(day)) left -= 1;
  }
  return day;
};

/** Working days from one date to another. Negative when the second one is earlier. */
export const getWorkdaysBetween = (from: string, to: string, daysOff: Set<string> = EMPTY_CALENDAR.daysOff): number => {
  const days = Math.round((toTime(to) - toTime(from)) / DAY);
  if (days < 0) return -getWorkdaysBetween(to, from, daysOff);
  const weeks = Math.floor(days / 7);
  let count = weeks * 5;
  for (let date = addDays(from, weeks * 7 + 1); date <= to; date = addDays(date, 1)) if (!isWeekend(date)) count += 1;
  for (const date of daysOff) if (date > from && date <= to && !isWeekend(date)) count -= 1;
  return count;
};

export const formatPeriod = ({ start_date, end_date }: Pick<TCalendarEntry, "start_date" | "end_date">) =>
  start_date === end_date
    ? (renderFormattedDate(start_date) ?? "")
    : `${renderFormattedDate(start_date)} – ${renderFormattedDate(end_date)}`;

export const getEntriesWithin = (start: string | null, end: string | null, entries: TCalendarEntry[]) => {
  const first = start ?? end;
  const last = end ?? start;
  if (!first || !last) return [];
  return entries.filter(({ start_date, end_date }) => start_date <= last && end_date >= first);
};

/** What is worth knowing about the dates of a work item. Nothing of it forbids them. */
export const getCalendarHints = (
  start: string | null,
  end: string | null,
  { entries, holidays }: TCalendarDays
): string[] => {
  const hints = getEntriesWithin(start, end, entries).map((entry) =>
    localText("During “{name}” ({period})", { name: entry.name, period: formatPeriod(entry) })
  );
  const startHoliday = start && holidays.get(start);
  const endHoliday = end && holidays.get(end);
  if (startHoliday) hints.push(localText("Starts on a public holiday: {name}", { name: startHoliday }));
  if (endHoliday && end !== start) hints.push(localText("Ends on a public holiday: {name}", { name: endHoliday }));
  return hints;
};
