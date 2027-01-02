/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { localText } from "@plane/i18n";
import type { TIssue } from "@plane/types";
import { addWorkdays, getWorkdaysBetween, isWeekend } from "./work-calendar";

type TDates = Pick<TIssue, "start_date" | "target_date">;
type TDated = Pick<TIssue, "id"> & TDates;

export type TDateWish = { shift: number } | { start_date?: string; target_date?: string };

export type TDatePlan = {
  updates: { id: string; start_date?: string; target_date?: string }[];
  /** Work items without dates cannot be moved */
  undated: number;
  /** What is done or cancelled stays as it was */
  closed: number;
  /** Would start after their end */
  reversed: number;
};

/**
 * Moves dates by working days, as the server does with what follows: weekends and days off are skipped and the
 * length in working days stays the same.
 */
export const shiftDates = ({ start_date, target_date }: TDates, days: number, daysOff: Set<string>) => {
  if (!start_date) return target_date ? { target_date: addWorkdays(target_date, days, daysOff) } : {};
  const start = addWorkdays(start_date, days, daysOff);
  if (!target_date) return { start_date: start };
  const isStartOff = isWeekend(start_date) || daysOff.has(start_date);
  const length = getWorkdaysBetween(start_date, target_date, daysOff) + (isStartOff ? 0 : 1);
  return { start_date: start, target_date: addWorkdays(start, Math.max(length - 1, 0), daysOff) };
};

/** What the wish means for each of the selected work items */
export const planDates = <T extends TDated>(
  issues: T[],
  wish: TDateWish,
  isClosed: (issue: T) => boolean,
  daysOff: Set<string>
): TDatePlan => {
  const plan: TDatePlan = { updates: [], undated: 0, closed: 0, reversed: 0 };
  for (const issue of issues) {
    if (isClosed(issue)) {
      plan.closed += 1;
      continue;
    }
    const dates = "shift" in wish ? shiftDates(issue, wish.shift, daysOff) : wish;
    if (!dates.start_date && !dates.target_date) {
      plan.undated += 1;
      continue;
    }
    const start = dates.start_date ?? issue.start_date;
    const end = dates.target_date ?? issue.target_date;
    if (start && end && start > end) plan.reversed += 1;
    if (start !== issue.start_date || end !== issue.target_date) plan.updates.push({ id: issue.id, ...dates });
  }
  return plan;
};

/** Why nothing was changed, in the words of the person who sees it */
export const describeRefusal = (error: unknown): string => {
  const { code, name } = (error ?? {}) as { code?: string; name?: string | null };
  switch (code) {
    case "BLOCKING_ACTIVE":
      return localText("“{name}” is blocked. Solve what blocks it first. Nothing was changed.", { name: name ?? "" });
    case "CHANGED_MEANWHILE":
      return localText("Some of it has been changed again in the meantime.");
    case "ASSIGNEE_UNAVAILABLE":
      return localText("One of these people is no longer a member of the project. Nothing was changed.");
    case "PHASE_UNAVAILABLE":
      return localText("This phase is no longer in use. Nothing was changed.");
    case "NOT_FOUND":
      return localText("Some of the tasks no longer exist. Please reload the page. Nothing was changed.");
    default:
      return localText("The change could not be saved. Please reload the page and try again.");
  }
};
