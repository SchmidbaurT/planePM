/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import type { TIssue } from "@plane/types";
import { addDays } from "./work-calendar";

export type TPhaseViewIssue = Pick<
  TIssue,
  "id" | "project_id" | "start_date" | "target_date" | "assignee_ids" | "sequence_id"
>;

export const PERIODS = ["all", "overdue", "this_week", "next_week"] as const;
export type TPeriod = (typeof PERIODS)[number];

export const GROUPINGS = ["project", "person", "due", "none"] as const;
export type TGrouping = (typeof GROUPINGS)[number];

/** Used as the key of the group for what has no person or no date */
export const WITHOUT = "none";

export type TIssueGroup<T> = { key: string; issues: T[] };

/** Monday of the week the day is in */
export const getMonday = (date: string) => {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
};

/** Whether someone has to work on it in the seven days from Monday on */
const isInWeek = ({ start_date, target_date }: TPhaseViewIssue, monday: string) => {
  const first = start_date ?? target_date;
  const last = target_date ?? start_date;
  return !!first && !!last && first <= addDays(monday, 6) && last >= monday;
};

export const isInPeriod = (issue: TPhaseViewIssue, period: TPeriod, today: string): boolean => {
  if (period === "overdue") return !!issue.target_date && issue.target_date < today;
  if (period === "this_week") return isInWeek(issue, getMonday(today));
  if (period === "next_week") return isInWeek(issue, addDays(getMonday(today), 7));
  return true;
};

/** What is due first comes first, what has no date comes last. */
export const sortByDue = <T extends TPhaseViewIssue>(issues: T[]): T[] =>
  sortBy(issues, [({ target_date }) => target_date ?? "9999", ({ start_date }) => start_date ?? "9999", "sequence_id"]);

const getKeys = (issue: TPhaseViewIssue, grouping: TGrouping): string[] => {
  if (grouping === "project") return [issue.project_id ?? WITHOUT];
  // Whoever shares a work item finds it in their own group
  if (grouping === "person") return issue.assignee_ids.length > 0 ? issue.assignee_ids : [WITHOUT];
  if (grouping === "due") return [issue.target_date ? getMonday(issue.target_date) : WITHOUT];
  return ["all"];
};

/** Groups in the order of their first due date, by name for persons, with what belongs nowhere at the end. */
export const groupIssues = <T extends TPhaseViewIssue>(
  issues: T[],
  grouping: TGrouping,
  getName: (key: string) => string
): TIssueGroup<T>[] => {
  const groups = new Map<string, T[]>();
  for (const issue of sortByDue(issues))
    for (const key of getKeys(issue, grouping)) groups.set(key, [...(groups.get(key) ?? []), issue]);
  const result = [...groups].map(([key, items]) => ({ key, issues: items }));
  return sortBy(result, [
    ({ key }) => key === WITHOUT,
    ({ key }) => (grouping === "person" ? getName(key).toLocaleLowerCase() : 0),
  ]);
};
