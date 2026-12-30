/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { getISOWeek, parseISO } from "date-fns";
import { sortBy } from "lodash-es";
import type { TMilestoneState, TWorkspaceMilestone } from "@/services/project/milestone.service";
import { getMonday } from "./phase-view";
import { getDaysBetween } from "./timeline-dependencies";
import { addDays } from "./work-calendar";

/** The days a time axis shows, both included */
export type TAxis = { start: string; end: string };

const MIN_WEEKS = 8;

/** An axis with some space around all of the dates, starting on a Monday. */
export const getAxis = (dates: string[], today: string): TAxis => {
  const sorted = sortBy([...dates, today]);
  const start = getMonday(addDays(sorted[0], -4));
  const end = addDays(sorted.at(-1)!, 14);
  const shortest = addDays(start, MIN_WEEKS * 7 - 1);
  return { start, end: end > shortest ? end : shortest };
};

/** Where on the axis the middle of a day is, from 0 to 1 */
export const getPosition = ({ start, end }: TAxis, date: string) =>
  (getDaysBetween(start, date) + 0.5) / (getDaysBetween(start, end) + 1);

/** The first day of every month on the axis, and the part of the month it starts with */
export const getMonths = (axis: TAxis): string[] => {
  const months = [axis.start];
  let [year, month] = axis.start.split("-").map(Number);
  for (;;) {
    month += 1;
    if (month > 12) [year, month] = [year + 1, 1];
    const first = `${year}-${String(month).padStart(2, "0")}-01`;
    if (first > axis.end) return months;
    months.push(first);
  }
};

/** Mondays with their calendar week, only as many as can be read next to each other */
export const getWeeks = (axis: TAxis, width: number, minWidth = 34) => {
  const weekWidth = (width / (getDaysBetween(axis.start, axis.end) + 1)) * 7;
  const step = weekWidth > 0 ? Math.ceil(minWidth / weekWidth) : 1;
  const weeks: { date: string; week: number }[] = [];
  for (let date = getMonday(axis.start); date <= axis.end; date = addDays(date, 7 * step))
    if (date >= axis.start) weeks.push({ date, week: getISOWeek(parseISO(date)) });
  return weeks;
};

/**
 * Puts labels of the same width below their points, one row lower wherever they would touch.
 * The points have to be in order.
 */
export const placeLabels = (points: number[], labelWidth: number, width: number, gap = 8) => {
  const ends: number[] = [];
  return points.map((point) => {
    const left = Math.max(0, Math.min(point - 8, width - labelWidth));
    const free = ends.findIndex((end) => end + gap <= left);
    const row = free === -1 ? ends.length : free;
    ends[row] = left + labelWidth;
    return { left, row };
  });
};

export const STATES: TMilestoneState[] = ["overdue", "at_risk", "open", "reached"];

/** What a project has to deliver next comes first, then what has no open delivery but another open date. */
export const sortByDelivery = <T extends { milestones: TWorkspaceMilestone[] }>(projects: T[]): T[] => {
  const next = (milestones: TWorkspaceMilestone[], isDelivery: boolean) =>
    sortBy(
      milestones.filter(({ state, kind }) => state !== "reached" && (!isDelivery || kind === "delivery")),
      "target_date"
    ).at(0)?.target_date ?? "9999";
  return sortBy(projects, [({ milestones }) => next(milestones, true), ({ milestones }) => next(milestones, false)]);
};
