/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TPlanMilestone, TProjectPlan } from "./schema";

const DAY = 86_400_000;

// Days are counted in UTC, so that a change of the clocks never makes one shorter
export const toDayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;
export const fromDayNumber = (value: number) => new Date(value * DAY).toISOString().slice(0, 10);

/** The week according to ISO 8601, as it is used in Germany */
export const getWeek = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  // The Thursday decides which year a week belongs to
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  return Math.ceil(((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
};

export type TMonth = { day: string; x: number; width: number };
export type TScale = {
  from: string;
  to: string;
  width: number;
  /** Left edge of a day */
  at: (day: string) => number;
  /** Right edge of a day */
  after: (day: string) => number;
  months: TMonth[];
  years: { year: string; x: number; width: number }[];
  /** Mondays, and only every second or fourth week where there is little room */
  weeks: { day: string; week: number; x: number; isLabeled: boolean }[];
};

const MIN_WEEK_LABEL = 15;

export const getPlanDays = (plan: TProjectPlan) =>
  [
    ...plan.phases.flatMap(({ start, end }) => [start, end]),
    ...plan.tasks.flatMap(({ start, end }) => [start, end]),
    ...plan.milestones.flatMap(({ date, end_date }) => [date, end_date]),
  ].filter((value): value is string => !!value);

/** Whole months from the first to the last day of the plan */
export const getScale = (days: string[], width: number): TScale | null => {
  if (days.length === 0) return null;
  const sorted = days.toSorted();
  const from = `${sorted[0].slice(0, 7)}-01`;
  const last = new Date(`${sorted[sorted.length - 1].slice(0, 7)}-01T00:00:00Z`);
  const end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1) / DAY;
  const start = toDayNumber(from);
  const perDay = width / (end - start);
  const position = (value: number) => (value - start) * perDay;

  const months: TMonth[] = [];
  for (let value = start; value < end; ) {
    const date = new Date(value * DAY);
    const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) / DAY;
    months.push({ day: fromDayNumber(value), x: position(value), width: (next - value) * perDay });
    value = next;
  }
  const years: TScale["years"] = [];
  for (const month of months) {
    const year = month.day.slice(0, 4);
    const current = years.at(-1);
    if (current?.year === year) current.width += month.width;
    else years.push({ year, x: month.x, width: month.width });
  }
  const step = [1, 2, 4, 8].find((count) => count * 7 * perDay >= MIN_WEEK_LABEL) ?? 16;
  const weeks: TScale["weeks"] = [];
  const weekday = new Date(start * DAY).getUTCDay() || 7;
  for (let value = start + ((8 - weekday) % 7); value < end; value += 7) {
    const day = fromDayNumber(value);
    const week = getWeek(day);
    weeks.push({ day, week, x: position(value), isLabeled: step === 1 || week % step === 1 });
  }
  return {
    from,
    to: fromDayNumber(end - 1),
    width,
    at: (day) => position(toDayNumber(day)),
    after: (day) => position(toDayNumber(day) + 1),
    months,
    years,
    weeks,
  };
};

export type TPlacedMilestone = TPlanMilestone & { x: number; side: "left" | "right"; lane: number; hasName: boolean };

/** The symbol reaches this far to the side of its date */
const SYMBOL = 5;

type TSide = TPlacedMilestone["side"];
type TPlace = Omit<TPlacedMilestone, "hasName"> & { from: number; to: number };

type TSpot = Pick<TPlace, "x" | "from" | "to" | "lane">;

/** From each symbol a line goes down through the plan, and it must not cross the name of another milestone */
const isFree = (place: TSpot, others: TSpot[]) =>
  others.every((other) => {
    if (other.lane === place.lane) return place.from >= other.to || place.to <= other.from;
    const [upper, lower] = other.lane < place.lane ? [other, place] : [place, other];
    return upper.x < lower.from || upper.x > lower.to;
  });

const placeInOrder = (items: { milestone: TPlanMilestone; x: number; width: number }[], first: TSide, end: number) => {
  const placed: TPlace[] = [];
  let lanes = 0;
  let crossings = 0;
  for (const { milestone, x, width } of items) {
    const sides: Record<TSide, [number, number]> = { right: [x - SYMBOL, x + width], left: [x - width, x + SYMBOL] };
    const order: TSide[] = first === "right" ? ["right", "left"] : ["left", "right"];
    const fitting = order.filter((side) => sides[side][0] >= -SYMBOL && sides[side][1] <= end + SYMBOL);
    const places = (fitting.length > 0 ? fitting : order.slice(0, 1)).map((side) => {
      const [from, to] = sides[side];
      return { side, from, to };
    });
    const found = Array.from({ length: lanes + 1 }, (_, lane) =>
      places.map((place) => Object.assign({ x, lane }, place))
    )
      .flat()
      .find((place) => isFree(place, placed));
    const place = found ?? { x, lane: lanes, ...places[0] };
    if (!found) crossings += 1;
    lanes = Math.max(lanes, place.lane + 1);
    placed.push({ ...milestone, ...place });
  }
  return { placed, lanes, crossings };
};

const placeBest = (items: { milestone: TPlanMilestone; x: number; width: number }[], end: number) => {
  const isAtEnd = ({ x, width }: (typeof items)[number]) => x + width > end;
  const orders = [
    [...items.filter(isAtEnd).toReversed(), ...items.filter((item) => !isAtEnd(item))],
    items,
    items.toReversed(),
  ];
  const ways = orders.flatMap((order) => (["right", "left"] as const).map((side) => placeInOrder(order, side, end)));
  return ways.reduce((best, way) =>
    way.crossings < best.crossings || (way.crossings === best.crossings && way.lanes < best.lanes) ? way : best
  );
};

/** More lines than this would take the room from the plan itself */
const MAX_LANES = 8;

/** Which names are left out, one step after the other, until the rest fits. The list of dates has all of them. */
const STEPS: ((milestone: TPlanMilestone) => boolean)[] = [
  () => false,
  ({ kind, is_reached }) => kind === "standard" && is_reached,
  ({ kind }) => kind === "standard",
  ({ kind }) => kind !== "delivery",
  () => true,
];

/**
 * Puts the names of the milestones on lines above the plan, on the right or the left of their symbol. What fits best
 * depends on how close they are, so a few ways are tried and the one without crossings and with the fewest lines wins.
 */
export const placeMilestones = (
  milestones: TPlanMilestone[],
  scale: TScale,
  getLabelWidth: (milestone: TPlanMilestone) => number
): { placed: TPlacedMilestone[]; lanes: number } => {
  const sorted = milestones
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map((milestone) => ({
      milestone,
      x: (scale.at(milestone.date) + scale.after(milestone.date)) / 2,
      width: getLabelWidth(milestone),
    }));
  for (const isNameless of STEPS) {
    const best = placeBest(
      sorted.filter(({ milestone }) => !isNameless(milestone)),
      scale.width
    );
    // Those without a name share the line next to the plan
    const others = sorted.filter(({ milestone }) => isNameless(milestone));
    const lanes = best.lanes + (others.length > 0 ? 1 : 0);
    if (lanes <= MAX_LANES || isNameless === STEPS.at(-1))
      return {
        placed: [
          ...best.placed.map((item) => Object.assign(item, { hasName: true })),
          ...others.map(({ milestone, x }) =>
            Object.assign({ x, side: "right" as const, lane: best.lanes, hasName: false }, milestone)
          ),
        ],
        lanes,
      };
  }
  return { placed: [], lanes: 0 };
};

/** Rows that fit on one page each. The name of a phase never stands alone at the end of a page. */
export const splitRows = <T extends { isPhase: boolean; height: number }>(rows: T[], height: number): T[][] => {
  const pages: T[][] = [[]];
  let used = 0;
  rows.forEach((row, index) => {
    const next = rows[index + 1];
    const needed = row.height + (row.isPhase && next && !next.isPhase ? next.height : 0);
    if (used + needed > height && pages[pages.length - 1].length > 0) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(row);
    used += row.height;
  });
  return pages;
};
