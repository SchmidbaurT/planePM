/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TPortfolioPhase } from "@plane/types";
import { addDays } from "./work-calendar";
import { getDaysBetween } from "./timeline-dependencies";

export type TPhaseSegment = {
  phase_id: string;
  start: string;
  end: string;
  /** How much of it is filled */ done: number;
};

type TDated = TPortfolioPhase & { start_date: string; end_date: string };
const isDated = (phase: TPortfolioPhase): phase is TDated =>
  !!phase.start_date && !!phase.end_date && phase.start_date <= phase.end_date;

/**
 * Cuts the bar of a project into its phases, one after the other. Where several take place at the same time, the one
 * that has begun last is shown. The phases have to be in their order.
 */
export const getPhaseSegments = (phases: TPortfolioPhase[]): TPhaseSegment[] => {
  const dated = phases.filter(isDated);
  const starts = [...new Set(dated.flatMap(({ start_date, end_date }) => [start_date, addDays(end_date, 1)]))];
  starts.sort();
  const segments: TPhaseSegment[] = [];
  for (const [index, start] of starts.slice(0, -1).entries()) {
    const end = addDays(starts[index + 1], -1);
    let shown: TDated | undefined;
    for (const phase of dated)
      if (phase.start_date <= start && phase.end_date >= end && (!shown || phase.start_date >= shown.start_date))
        shown = phase;
    if (!shown) continue;
    const last = segments.at(-1);
    if (last?.phase_id === shown.phase_id && addDays(last.end, 1) === start) last.end = end;
    else segments.push({ phase_id: shown.phase_id, start, end, done: 0 });
  }
  for (const segment of segments) {
    const { start_date, end_date, progress } = dated.find(({ phase_id }) => phase_id === segment.phase_id)!;
    const days = ((getDaysBetween(start_date, end_date) + 1) * (progress ?? 0)) / 100;
    const length = getDaysBetween(segment.start, segment.end) + 1;
    const done = Math.min(length, Math.max(0, days - getDaysBetween(start_date, segment.start)));
    segment.done = Math.round((done / length) * 100);
  }
  return segments;
};
