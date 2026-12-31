/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import { CalendarClock, Diamond, Truck, Users, Wrench } from "lucide-react";
import { observer } from "mobx-react";
import { cn, renderFormattedDate } from "@plane/utils";
import type { TDeliveryBuffer } from "@plane/types";
import { describeDeliveryBuffer, getBufferLevel, getUrgency, toLocalISODate } from "@/helpers/deadline";
import type { TBufferLevel, TUrgency } from "@/helpers/deadline";
import { addDays, addWorkdays } from "@/helpers/work-calendar";
import { useWorkCalendar } from "@/hooks/use-work-calendar";
import { useTimeLineChartStore } from "@/hooks/use-timeline-chart";
import type { TMilestoneKind, TProjectMilestone } from "@/services/project/milestone.service";
import { HEADER_HEIGHT } from "./constants";

const ICONS = { standard: Diamond, delivery: Truck, commissioning: Wrench, visit: Users };

export function MilestoneKindIcon({
  kind,
  size = 14,
  className,
}: {
  kind: TMilestoneKind;
  size?: number;
  className?: string;
}) {
  const Icon = ICONS[kind] ?? CalendarClock;
  return <Icon size={size} className={cn("shrink-0", className)} aria-hidden="true" />;
}

/** Quiet while there is time, clearer when the day comes close. The kind is told apart by the icon as well. */
const COLORS: Record<Exclude<TMilestoneKind, "standard">, string> = {
  delivery: "text-danger-primary",
  commissioning: "text-accent-primary",
  visit: "text-secondary",
};
const LINES: Record<TUrgency, string> = {
  calm: "border-l border-dashed opacity-50",
  soon: "border-l-2 border-solid opacity-60",
  overdue: "border-l-2 border-solid opacity-60",
};

const LABEL_HEIGHT = 24;

export const BUFFER_COLORS: Record<TBufferLevel, string> = {
  enough: "text-tertiary",
  low: "text-warning-primary",
  empty: "text-danger-primary",
};
const STRIPES = "repeating-linear-gradient(135deg, currentColor 0 1px, transparent 1px 7px)";

/** The days before a delivery that are kept free: striped, and shaded as far as the work already takes them */
const DeliveryBuffer = observer(function DeliveryBuffer({ buffer, end }: { buffer: TDeliveryBuffer; end: number }) {
  const { getPositionFromDateOnGantt, currentViewData } = useTimeLineChartStore();
  const { days } = useWorkCalendar();
  const dayWidth = currentViewData?.data.dayWidth ?? 0;
  const left = getPositionFromDateOnGantt(`${buffer.start_date}T00:00:00`, 0);
  if (left === undefined || left < 0 || left >= end) return null;
  const lastUsed = buffer.used ? addWorkdays(addDays(buffer.start_date, -1), buffer.used, days.daysOff) : undefined;
  const used = lastUsed ? (getPositionFromDateOnGantt(`${lastUsed}T00:00:00`, 0) ?? left) + dayWidth - left : 0;
  return (
    <div
      className={cn("pointer-events-none absolute bottom-0", BUFFER_COLORS[getBufferLevel(buffer)])}
      style={{ left, width: end - left, top: HEADER_HEIGHT }}
      data-testid="timeline-buffer"
    >
      <div className="absolute inset-0 opacity-30" style={{ backgroundImage: STRIPES }} />
      <div className="absolute inset-y-0 left-0 bg-current opacity-15" style={{ width: Math.min(used, end - left) }} />
    </div>
  );
});

/** Fixed dates as thin lines through the whole timeline, with their name at the top. */
export const TimelineDeadlines = observer(function TimelineDeadlines({
  milestones,
  onOpen,
}: {
  milestones: TProjectMilestone[];
  onOpen: (id: string) => void;
}) {
  const { getPositionFromDateOnGantt, currentViewData } = useTimeLineChartStore();
  const dayWidth = currentViewData?.data.dayWidth ?? 0;
  const today = toLocalISODate(new Date());
  const position = (date: string) => getPositionFromDateOnGantt(`${date}T00:00:00`, 0);

  // Labels that are close to each other go below one another
  const levels: number[] = [];
  const open = milestones.filter((milestone) => milestone.kind !== "standard" && !milestone.completed_at);
  const deadlines = sortBy(open, "target_date").flatMap((milestone) => {
    const start = position(milestone.target_date);
    if (start === undefined || start < 0) return [];
    const end = milestone.end_date ? position(milestone.end_date) : undefined;
    const left = end === undefined ? start + dayWidth / 2 : start;
    const free = levels.findIndex((taken) => taken < left);
    const level = free === -1 ? levels.length : free;
    levels[level] = left + milestone.name.length * 7 + 40;
    return [
      {
        milestone,
        left,
        width: end === undefined ? 0 : end + dayWidth - start,
        level,
        color: COLORS[milestone.kind as keyof typeof COLORS],
        urgency: getUrgency(milestone, today),
      },
    ];
  });

  return (
    <>
      {deadlines.map(
        ({ milestone, left }) =>
          milestone.buffer && <DeliveryBuffer key={milestone.id} buffer={milestone.buffer} end={left - dayWidth / 2} />
      )}
      {deadlines.map(({ milestone, left, width, color, urgency }) => (
        <div
          key={milestone.id}
          className={cn("pointer-events-none absolute bottom-0", color)}
          style={{ left, width, top: HEADER_HEIGHT }}
          data-testid="timeline-deadline"
        >
          {width > 0 && <div className="absolute inset-0 bg-current opacity-[0.06]" />}
          <div className={cn("absolute inset-y-0 left-0 border-current", LINES[urgency])} />
        </div>
      ))}
      {deadlines.map(({ milestone, left, level, color }) => (
        <div
          key={milestone.id}
          className="pointer-events-none absolute bottom-0 z-[6]"
          style={{ left, top: HEADER_HEIGHT }}
        >
          <button
            type="button"
            className={cn(
              "pointer-events-auto sticky flex items-center gap-1 rounded-r-sm border border-l-0 border-subtle bg-surface-1 px-1.5 text-11 whitespace-nowrap",
              color
            )}
            style={{ top: HEADER_HEIGHT + 4 + level * LABEL_HEIGHT, marginTop: 4 + level * LABEL_HEIGHT, height: 20 }}
            title={[
              milestone.name,
              [milestone.target_date, milestone.end_date]
                .filter(Boolean)
                .map((date) => renderFormattedDate(date))
                .join(" – "),
              milestone.owner_name,
              milestone.buffer && describeDeliveryBuffer(milestone.buffer),
            ]
              .filter(Boolean)
              .join(" · ")}
            onClick={() => onOpen(milestone.id)}
          >
            <MilestoneKindIcon kind={milestone.kind} size={12} />
            {milestone.name}
          </button>
        </div>
      ))}
    </>
  );
});
