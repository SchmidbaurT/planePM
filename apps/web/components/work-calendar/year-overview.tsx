/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
import { MONTHS_LIST } from "@plane/constants";
import { localText } from "@plane/i18n";
import { cn, renderFormattedDate } from "@plane/utils";
import { toLocalISODate } from "@/helpers/deadline";
import { getEntriesWithin } from "@/helpers/work-calendar";
import type { TCalendarDays } from "@/helpers/work-calendar";

type Props = { year: number; days: TCalendarDays; onSelect?: (day: string) => void };

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/** The whole year at a glance, with the names of the days on the mouse. */
export function YearOverview({ year, days, onSelect }: Props) {
  const today = toLocalISODate(new Date());
  const months = useMemo(
    () =>
      Array.from({ length: 12 }, (_, month) => ({
        month,
        // Weeks begin on a Monday
        offset: (new Date(year, month, 1).getDay() + 6) % 7,
        dates: Array.from({ length: new Date(year, month + 1, 0).getDate() }, (__, index) =>
          toLocalISODate(new Date(year, month, index + 1))
        ),
      })),
    [year]
  );

  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3 xl:grid-cols-4">
      {months.map(({ month, offset, dates }) => (
        <section key={month} aria-label={`${localText(MONTHS_LIST[month + 1].title)} ${year}`}>
          <h5 className="mb-1.5 text-12 font-medium">{localText(MONTHS_LIST[month + 1].title)}</h5>
          <div className="grid grid-cols-7 gap-y-0.5 text-center text-11">
            {WEEKDAYS.map((weekday) => (
              <span key={weekday} className="pb-0.5 text-tertiary">
                {localText(weekday)}
              </span>
            ))}
            {dates.map((date, index) => {
              const holiday = days.holidays.get(date);
              const entries = getEntriesWithin(date, date, days.entries);
              const isWeekend = (offset + index) % 7 > 4;
              const names = [holiday, ...entries.map(({ name }) => name)].filter(Boolean);
              const label = [renderFormattedDate(date), ...names].join(" · ");
              const className = cn("h-6 leading-6", {
                "text-tertiary": isWeekend && !holiday,
                "bg-warning-subtle": entries.length > 0,
                "bg-layer-3 font-semibold": !!holiday || entries.some(({ is_day_off }) => is_day_off),
                "ring-1 ring-accent-strong ring-inset": date === today,
              });
              const style = index === 0 ? { gridColumnStart: offset + 1 } : undefined;
              return onSelect ? (
                <button
                  key={date}
                  type="button"
                  className={cn(className, "rounded-xs outline-none hover:bg-layer-2 focus-visible:ring-2")}
                  style={style}
                  title={label}
                  aria-label={label}
                  onClick={() => onSelect(date)}
                >
                  {index + 1}
                </button>
              ) : (
                <span key={date} className={className} style={style} title={names.length > 0 ? label : undefined}>
                  {index + 1}
                </span>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
