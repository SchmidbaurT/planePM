/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TGanttViews } from "@plane/types";

export type TTimelinePosition = {
  /** Day in the middle of the visible chart, as yyyy-mm-dd. */
  date: string;
  /** How far into that day the middle is, from 0 to 1. */
  fraction: number;
  scrollTop: number;
  view: TGanttViews;
};

type TChartGeometry = { scrollLeft: number; clientWidth: number; sidebarWidth: number; dayWidth: number };

const KEY = "timeline-position:";
const DAY = 24 * 60 * 60 * 1000;
const VIEWS = new Set<TGanttViews>(["week", "month", "quarter"]);

// Calendar days as UTC, so that a change to summer time does not shift the position.
const toDayNumber = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;

export const getCenter = (startDate: Date, geometry: TChartGeometry) => {
  const { scrollLeft, clientWidth, sidebarWidth, dayWidth } = geometry;
  const days = (scrollLeft + (clientWidth - sidebarWidth) / 2) / dayWidth;
  const wholeDays = Math.floor(days);
  return {
    date: new Date((toDayNumber(startDate) + wholeDays) * DAY).toISOString().slice(0, 10),
    fraction: days - wholeDays,
  };
};

export const getScrollLeft = (
  startDate: Date,
  center: Pick<TTimelinePosition, "date" | "fraction">,
  geometry: Omit<TChartGeometry, "scrollLeft">
) => {
  const { clientWidth, sidebarWidth, dayWidth } = geometry;
  const days = Date.parse(center.date) / DAY - toDayNumber(startDate) + center.fraction;
  return Math.max(0, days * dayWidth - (clientWidth - sidebarWidth) / 2);
};

/** Local midnight of the stored day, the format the chart calculates with. */
export const toLocalDate = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
};

/** Remembers the visible part of a timeline until the browser tab is closed. */
export const saveTimelinePosition = (key: string, position: TTimelinePosition) => {
  try {
    window.sessionStorage.setItem(KEY + key, JSON.stringify(position));
  } catch {
    // Without storage the timeline opens on today, as it always did.
  }
};

export const loadTimelinePosition = (key: string): TTimelinePosition | undefined => {
  try {
    const position = JSON.parse(window.sessionStorage.getItem(KEY + key) ?? "null") as TTimelinePosition | null;
    if (
      !position ||
      Number.isNaN(Date.parse(position.date)) ||
      !Number.isFinite(position.fraction) ||
      !Number.isFinite(position.scrollTop) ||
      !VIEWS.has(position.view)
    )
      return undefined;
    return position;
  } catch {
    return undefined;
  }
};
