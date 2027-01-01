/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { localText } from "@plane/i18n";
import type { TPortfolioMilestone } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { describeDeliveryBuffer, getCountdown, getKindLabel, getWeekLabel, toLocalISODate } from "@/helpers/deadline";
import { getMonths, getPosition, getWeeks } from "@/helpers/milestone-axis";
import type { TAxis } from "@/helpers/milestone-axis";
import type { TMilestoneReason, TMilestoneState } from "@/services/project/milestone.service";

/** The width of an element, also when the window or the sidebar changes */
export function useWidth() {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, width] as const;
}

export const getStateLabel = (state: TMilestoneState) =>
  localText({ reached: "Reached", open: "On schedule", at_risk: "At risk", overdue: "Overdue" }[state]);

const STATE_TEXT: Record<TMilestoneState, string> = {
  reached: "text-success-primary",
  open: "text-secondary",
  at_risk: "text-warning-primary",
  overdue: "text-danger-primary",
};
const DIAMONDS: Record<TMilestoneState, string> = {
  reached: "border-success-strong bg-success-primary",
  open: "border-accent-strong bg-surface-1",
  at_risk: "border-warning-strong bg-warning-primary",
  overdue: "border-danger-strong bg-danger-primary",
};

/** The state in words and with a sign, so that it does not depend on the colour alone */
export function StateLabel({ state }: { state: TMilestoneState }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", STATE_TEXT[state])}>
      {state === "reached" && <Check size={13} />}
      {(state === "at_risk" || state === "overdue") && <AlertTriangle size={13} />}
      {getStateLabel(state)}
    </span>
  );
}

export function StateDiamond({ state, className }: { state: TMilestoneState; className?: string }) {
  return <span className={cn("block size-3 rotate-45 rounded-[2px] border-2", DIAMONDS[state], className)} />;
}

export const describeReason = ({ kind, issue, days, waits_for }: TMilestoneReason) => {
  if (kind === "dependency")
    return localText("“{name}” starts before “{other}” is done", { name: issue.name, other: waits_for?.name ?? "" });
  const params = { name: issue.name, date: renderFormattedDate(issue.target_date ?? "") ?? "", count: days ?? 0 };
  return days === 1
    ? localText("“{name}” ends on {date}, one day after this date", params)
    : localText("“{name}” ends on {date}, {count} days after this date", params);
};

export const getPeriodLabel = ({ target_date, end_date }: Pick<TPortfolioMilestone, "target_date" | "end_date">) =>
  [target_date, end_date]
    .filter(Boolean)
    .map((day) => renderFormattedDate(day!))
    .join(" – ");

/** Everything about a milestone in a few lines, for when the mouse rests on it */
export const getSummary = (
  milestone: Pick<
    TPortfolioMilestone,
    "name" | "kind" | "target_date" | "end_date" | "completed_at" | "buffer" | "state" | "reasons"
  >
) =>
  [
    milestone.kind === "standard" ? milestone.name : `${milestone.name} · ${getKindLabel(milestone.kind)}`,
    `${getPeriodLabel(milestone)} ${getWeekLabel(milestone)}`,
    milestone.state === "reached"
      ? getStateLabel("reached")
      : `${getStateLabel(milestone.state)} · ${getCountdown(milestone, toLocalISODate(new Date()))}`,
    ...(milestone.buffer ? [describeDeliveryBuffer(milestone.buffer)] : []),
    ...milestone.reasons.map(describeReason),
  ].join("\n");

/** Months and calendar weeks with a line for today. What is drawn on the axis goes inside. */
export function TimeAxis({ axis, width, children }: { axis: TAxis; width: number; children?: ReactNode }) {
  const left = (date: string) => `${(getPosition(axis, date) - getPosition(axis, axis.start)) * 100}%`;
  const today = toLocalISODate(new Date());
  const isTodayShown = today >= axis.start && today <= axis.end;
  return (
    <>
      <div className="relative h-11 border-b border-subtle text-11 text-tertiary select-none" aria-hidden="true">
        {getMonths(axis).map((date, index, months) => {
          const end = months[index + 1] ?? axis.end;
          const isWide = (getPosition(axis, end) - getPosition(axis, date)) * width > 60;
          return (
            <span
              key={date}
              className="absolute top-0 h-6 truncate border-l border-subtle pt-1 pl-1.5 text-12 font-medium text-secondary"
              style={{ left: left(date) }}
            >
              {isWide &&
                new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "short", year: "numeric" })}
            </span>
          );
        })}
        {getWeeks(axis, width).map(({ date, week }) => (
          <span
            key={date}
            className="absolute top-6 h-5 border-l border-subtle pt-0.5 pl-1.5 tabular-nums"
            style={{ left: left(date) }}
          >
            {week}
          </span>
        ))}
      </div>
      <div className="relative">
        {isTodayShown && (
          <span
            className="absolute inset-y-0 z-[1] w-px bg-accent-primary"
            style={{ left: `${getPosition(axis, today) * 100}%` }}
            title={localText("Today")}
          />
        )}
        {children}
      </div>
    </>
  );
}
