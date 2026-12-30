/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IState, TIssue } from "@plane/types";

export const PROGRESS_STEP = 5;

type TProgressState = Pick<IState, "id" | "group" | "is_blocked">;
type TProgressIssue = Pick<TIssue, "state_id" | "progress" | "is_progress_calculated">;

/** Changes to these fields can change the progress of the work item or of the ones above it. */
const FIELDS: (keyof TIssue)[] = [
  "progress",
  "state_id",
  "start_date",
  "target_date",
  "parent_id",
  "blocker_issue_ids",
];

export const isProgressAffected = (data: Partial<TIssue>) => FIELDS.some((field) => field in data);

export const clampProgress = (value: number) =>
  Math.min(100, Math.max(0, Math.round(value / PROGRESS_STEP) * PROGRESS_STEP));

/** Done is always 100 %, also in the moment before the server has answered. */
export const getShownProgress = (issue: TProgressIssue | undefined, state: TProgressState | undefined) =>
  state?.group === "completed" ? 100 : (issue?.progress ?? 0);

/** The first progress starts the work, the server does the same. Blocked work items stay blocked. */
export const getProgressUpdate = (
  value: number,
  state: TProgressState | undefined,
  projectStates: TProgressState[] | undefined
): Partial<TIssue> => {
  if (value > 0 && (state?.group === "backlog" || state?.group === "unstarted")) {
    const started = projectStates?.find((option) => option.group === "started" && !option.is_blocked);
    if (started) return { progress: value, state_id: started.id };
  }
  return { progress: value };
};

export const formatProgress = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, { style: "percent" }).format(value / 100);

/** For lists of projects, a dash where nothing has been planned yet */
export const formatProgressOrDash = (value: number | null | undefined, locale: string) =>
  value === null || value === undefined ? "-" : formatProgress(value, locale);
