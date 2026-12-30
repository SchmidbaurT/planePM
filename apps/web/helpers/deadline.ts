/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { getISOWeek, parseISO } from "date-fns";
import { sortBy } from "lodash-es";
import { localText } from "@plane/i18n";
import type { TMilestoneKind, TProjectMilestone } from "@/services/project/milestone.service";
import { getDaysBetween } from "./timeline-dependencies";

type TDeadline = Pick<TProjectMilestone, "kind" | "target_date" | "end_date" | "completed_at">;

/** From this many days on a date is shown more clearly. */
const SOON = 14;

export const MILESTONE_KINDS: TMilestoneKind[] = ["standard", "delivery", "commissioning", "visit"];

export const getKindLabel = (kind: TMilestoneKind) =>
  localText(
    { standard: "Milestone", delivery: "Delivery date", commissioning: "Commissioning", visit: "Customer visit" }[kind]
  );

/** Only these can take more than one day. */
export const hasLastDay = (kind: TMilestoneKind) => kind === "commissioning" || kind === "visit";

export const toLocalISODate = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");

export type TUrgency = "overdue" | "soon" | "calm";

export const getUrgency = ({ target_date, end_date }: TDeadline, today: string): TUrgency => {
  if (getDaysBetween(today, end_date ?? target_date) < 0) return "overdue";
  return getDaysBetween(today, target_date) <= SOON ? "soon" : "calm";
};

/** E.g. "Delivery in 23 days" */
export const getCountdown = (deadline: TDeadline, today: string): string => {
  const { kind, target_date, end_date } = deadline;
  const params = { what: kind === "delivery" ? localText("Delivery") : getKindLabel(kind) };
  const days = getDaysBetween(today, target_date);
  const late = -getDaysBetween(today, end_date ?? target_date);
  if (late === 1) return localText("{what} one day overdue", params);
  if (late > 1) return localText("{what} {count} days overdue", { ...params, count: late });
  if (days < 0) return localText("{what} in progress", params);
  if (days === 0) return localText("{what} today", params);
  if (days === 1) return localText("{what} tomorrow", params);
  return localText("{what} in {count} days", { ...params, count: days });
};

/** The calendar week, which is how dates are talked about in the workshop. E.g. "(CW 7)" */
export const getWeekLabel = ({ target_date }: TDeadline) =>
  localText("(CW {week})", { week: getISOWeek(parseISO(target_date)) });

/** Only the days, e.g. "23 days", for places where the icon says what it is about. */
export const getShortCountdown = ({ target_date }: TDeadline, today: string): string => {
  const days = getDaysBetween(today, target_date);
  if (days === 0) return localText("today");
  return Math.abs(days) === 1 ? localText("{count} day", { count: days }) : localText("{count} days", { count: days });
};

/** The next open delivery and the next open commissioning, that is what the project works towards. */
export const getNextDeadlines = <T extends TDeadline>(milestones: T[]): T[] =>
  (["delivery", "commissioning"] as const).flatMap((kind) =>
    sortBy(
      milestones.filter((milestone) => milestone.kind === kind && !milestone.completed_at),
      (milestone) => milestone.target_date
    ).slice(0, 1)
  );
