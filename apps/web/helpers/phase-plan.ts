/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import type { TIssue, TPhase, TProjectPhase, TStateGroups } from "@plane/types";
import { getHierarchyRows } from "./planning";
import { getDaysBetween } from "./timeline-dependencies";

export type TPlanIssue = Pick<
  TIssue,
  "id" | "parent_id" | "phase_id" | "start_date" | "target_date" | "sort_order" | "sequence_id"
> & { progress: number; group: TStateGroups | undefined };

export type TPhaseState = "empty" | "planned" | "running" | "late" | "done";

export type TPhaseSummary = {
  start_date: string | null;
  end_date: string | null;
  progress: number;
  total: number;
  state: TPhaseState;
  /** Working days between the agreed end and the one that follows from the work items, later is positive */
  deviation: number;
};

/** Work items without a phase have a group of their own at the end. */
const WITHOUT_PHASE = "none";

export const getPhaseRowId = (phaseId: string | null | undefined) => `phase:${phaseId ?? WITHOUT_PHASE}`;
export const isPhaseRow = (rowId: string) => rowId.startsWith("phase:");
export const getPhaseIdOfRow = (rowId: string) => {
  const id = rowId.slice("phase:".length);
  return id === WITHOUT_PHASE ? null : id;
};

const isWeekday = (day: number) => day !== 0 && day !== 6;

/** Working days from one date to another. Negative when the second one is earlier. */
export const getWorkdaysBetween = (from: string, to: string): number => {
  const days = getDaysBetween(from, to);
  if (days < 0) return -getWorkdaysBetween(to, from);
  const first = new Date(`${from}T00:00:00Z`).getUTCDay();
  const weeks = Math.floor(days / 7);
  let count = weeks * 5;
  for (let day = weeks * 7 + 1; day <= days; day++) if (isWeekday((first + day) % 7)) count += 1;
  return count;
};

const getWeight = ({ start_date, target_date }: TPlanIssue) =>
  start_date && target_date && target_date >= start_date ? getDaysBetween(start_date, target_date) + 1 : 1;

/** Cancelled work items neither take time nor hold anything up. */
const isCounted = ({ group }: TPlanIssue) => group !== "cancelled";

const isStarted = ({ group, progress }: TPlanIssue) => group === "started" || group === "completed" || progress > 0;

/**
 * Period, progress and state of a phase, all of it from its work items.
 *
 * The progress follows the rule for parents and their parts: weighted by duration, and a work item that
 * belongs to another one of the same phase is already in there.
 */
export const getPhaseSummary = (
  issues: TPlanIssue[],
  plan: Pick<TProjectPhase, "start_date" | "end_date"> | undefined,
  today: string
): TPhaseSummary => {
  const counted = issues.filter(isCounted);
  const dates = counted.flatMap(({ start_date, target_date }) => [start_date, target_date]).filter((date) => !!date);
  const start = sortBy(dates)[0] ?? null;
  const end = sortBy(dates).at(-1) ?? null;
  const ids = new Set(counted.map(({ id }) => id));
  const top = counted.filter(({ parent_id }) => !parent_id || !ids.has(parent_id));
  const weight = top.reduce((sum, issue) => sum + getWeight(issue), 0);
  const value = weight ? top.reduce((sum, issue) => sum + getWeight(issue) * issue.progress, 0) / weight : 0;
  // 0 and 100 only when it is exactly that
  const progress = value <= 0 || value >= 100 ? value : Math.min(99, Math.max(1, Math.round(value)));

  let state: TPhaseState = "planned";
  if (counted.length === 0) state = "empty";
  else if (counted.every(({ group }) => group === "completed")) state = "done";
  else {
    const hasStarted = counted.some(isStarted);
    const due = sortBy([plan?.end_date, end].filter((date) => !!date))[0];
    if ((due && due < today) || (!hasStarted && start && start < today)) state = "late";
    else if (hasStarted) state = "running";
  }
  return {
    start_date: start,
    end_date: end,
    progress,
    total: counted.length,
    state,
    deviation: plan?.end_date && end ? getWorkdaysBetween(plan.end_date, end) : 0,
  };
};

export type TPlanRow = { id: string; depth: number; phase?: TPhase | null };

/**
 * The rows of the plan: the phases in their order, below each open one its work items. A phase that is
 * switched off or not needed is left out as long as nothing belongs to it, so no work item can disappear.
 */
export const getPlanRows = (
  phases: TPhase[],
  plans: Record<string, TProjectPhase>,
  issues: TPlanIssue[],
  expanded: Set<string>
): { rows: TPlanRow[]; hidden: TPhase[] } => {
  const byPhase = new Map<string, TPlanIssue[]>();
  const known = new Set(phases.map(({ id }) => id));
  for (const issue of issues) {
    const id = getPhaseRowId(issue.phase_id && known.has(issue.phase_id) ? issue.phase_id : null);
    byPhase.set(id, [...(byPhase.get(id) ?? []), issue]);
  }
  const rows: TPlanRow[] = [];
  const add = (rowId: string, phase: TPhase | null) => {
    rows.push({ id: rowId, depth: 0, phase });
    if (!expanded.has(rowId)) return;
    const own = sortBy(byPhase.get(rowId) ?? [], "sort_order", "sequence_id");
    const children = getHierarchyRows(
      own.map(({ id }) => id),
      Object.fromEntries(own.map((issue) => [issue.id, issue])),
      expanded
    );
    rows.push(...children.map(({ id, depth }) => ({ id, depth: depth + 1 })));
  };
  const hidden: TPhase[] = [];
  for (const phase of phases) {
    const rowId = getPhaseRowId(phase.id);
    if (byPhase.has(rowId) || (phase.is_active && plans[phase.id]?.is_needed !== false)) add(rowId, phase);
    else if (phase.is_active) hidden.push(phase);
  }
  if (byPhase.has(getPhaseRowId(null))) add(getPhaseRowId(null), null);
  return { rows, hidden };
};

/** The work item and everything below it that is in the same phase, that is what moves to another one. */
export const getMovedAlong = (issueId: string, issues: TPlanIssue[]): string[] => {
  const phaseId = issues.find(({ id }) => id === issueId)?.phase_id ?? null;
  const result = [issueId];
  for (const id of result)
    for (const issue of issues)
      if (issue.parent_id === id && (issue.phase_id ?? null) === phaseId && !result.includes(issue.id))
        result.push(issue.id);
  return result;
};
