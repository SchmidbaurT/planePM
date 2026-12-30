/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { cn } from "@plane/utils";
import { toLocalISODate } from "@/helpers/deadline";
import { formatPeriod } from "@/helpers/work-calendar";
import { useTimeLineChartStore } from "@/hooks/use-timeline-chart";
import { useWorkCalendar } from "@/hooks/use-work-calendar";
import { HEADER_HEIGHT, SIDEBAR_WIDTH } from "./constants";

/** From this width of a day on there is room for the name of a holiday. */
const MIN_DAY_WIDTH = 16;

/** Public holidays shaded like weekends, company vacations as a light stripe with their name below. */
export const CalendarBands = observer(function CalendarBands() {
  const { getPositionFromDateOnGantt, currentViewData } = useTimeLineChartStore();
  const { days } = useWorkCalendar();
  if (!currentViewData) return null;
  const { dayWidth, startDate, endDate } = currentViewData.data;
  const first = toLocalISODate(startDate);
  const last = toLocalISODate(endDate);
  const isShown = (start: string, end: string) => start <= last && end >= first;
  // Only up to the edges of the chart, or it would become wider than its days
  const place = (start: string, end: string) => {
    const left = getPositionFromDateOnGantt(`${start < first ? first : start}T00:00:00`, 0) ?? 0;
    const right = getPositionFromDateOnGantt(`${end > last ? last : end}T00:00:00`, dayWidth) ?? left;
    return { left, width: right - left, top: HEADER_HEIGHT };
  };
  const entries = days.entries.filter(({ start_date, end_date }) => isShown(start_date, end_date));

  return (
    <>
      {[...days.holidays]
        .filter(([date]) => isShown(date, date))
        .map(([date, name]) => (
          <div
            key={date}
            className="pointer-events-none absolute bottom-0 flex flex-col items-center justify-end"
            style={place(date, date)}
            data-testid="timeline-holiday"
          >
            <div className="absolute inset-0 bg-current text-tertiary opacity-10" />
            {dayWidth >= MIN_DAY_WIDTH && (
              <span className="sticky bottom-9 mb-9 rotate-180 text-11 whitespace-nowrap text-tertiary [writing-mode:vertical-rl]">
                {name}
              </span>
            )}
          </div>
        ))}
      {entries.map((entry) => (
        <div
          key={entry.id}
          className="pointer-events-none absolute bottom-0 border-x border-dashed border-current text-warning-primary/50"
          style={place(entry.start_date, entry.end_date)}
          data-testid="timeline-vacation"
        >
          <div className={cn("h-full bg-current", entry.is_day_off ? "opacity-20" : "opacity-10")} />
        </div>
      ))}
      {entries.map((entry) => (
        <div
          key={entry.id}
          className="pointer-events-none absolute bottom-0 z-[5] flex flex-col items-start justify-end"
          style={place(entry.start_date, entry.end_date)}
        >
          <span
            className="pointer-events-auto sticky bottom-2 mb-2 ml-1 rounded-sm border border-subtle bg-surface-1 px-1.5 py-0.5 text-11 whitespace-nowrap text-warning-primary"
            style={{ left: SIDEBAR_WIDTH + 4 }}
            title={`${entry.name} · ${formatPeriod(entry)}`}
          >
            {entry.name}
          </span>
        </div>
      ))}
    </>
  );
});
