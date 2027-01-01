/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { localText } from "@plane/i18n";
import type { TScheduleConflict, TTimelineRelation } from "@plane/types";

/** Relations that say something about the order of work, in contrast to "relates to" and the like. */
const ORDER_RELATIONS = new Set(["blocked_by", "finish_to_start", "start_before", "finish_before"]);

export const isOrderRelation = (relation: TTimelineRelation) => ORDER_RELATIONS.has(relation.relation_type);

export type TRelationGroup = "conflict" | "blocked" | "planned" | "done";

/** Every relation belongs to one group, so that the numbers add up. */
export const getRelationGroup = (relation: TTimelineRelation): TRelationGroup => {
  if (relation.is_blocking) return "blocked";
  if (relation.date_conflict) return "conflict";
  return relation.is_active ? "planned" : "done";
};

type TPoint = { x: number; y: number };

/** A line with right angles and slightly rounded corners. */
const toPath = (points: TPoint[], radius = 4) => {
  const corners = points.filter(
    ({ x, y }, index) => index === 0 || x !== points[index - 1].x || y !== points[index - 1].y
  );
  return corners
    .map((point, index) => {
      const before = corners[index - 1];
      const after = corners[index + 1];
      if (!before) return `M ${point.x} ${point.y}`;
      if (!after) return `L ${point.x} ${point.y}`;
      const towards = (other: TPoint) => {
        const length = Math.abs(other.x - point.x) + Math.abs(other.y - point.y);
        const step = Math.min(radius, length / 2) / length;
        return `${point.x + (other.x - point.x) * step} ${point.y + (other.y - point.y) * step}`;
      };
      return `L ${towards(before)} Q ${point.x} ${point.y} ${towards(after)}`;
    })
    .join(" ");
};

export type TBarPosition = {
  row: number;
  /** The dates of the work item itself. Differs from the bar when only the bar of its parent is visible. */
  left: number;
  right: number;
  isInsideOther?: boolean;
};

/**
 * The line between two bars. It leaves at the end of the predecessor and drops into the start of the
 * successor, so in a plan that fits together no line runs backwards. Only a conflict does.
 */
export const getDependencyPath = (
  relationType: string,
  source: TBarPosition,
  target: TBarPosition,
  { rowHeight, barHeight }: { rowHeight: number; barHeight: number }
): string | undefined => {
  if (source.row === target.row || ![source.left, source.right, target.left, target.right].every(Number.isFinite))
    return undefined;
  const isDown = target.row > source.row;
  const middle = (row: number) => (row + 0.5) * rowHeight;
  /** The edge of a bar that faces the other one, and the gap between two rows next to it */
  const edge = (row: number, isBelow: boolean) => middle(row) + (isBelow ? 1 : -1) * (barHeight / 2);
  const gap = (row: number, isBelow: boolean) => (isBelow ? row + 1 : row) * rowHeight;

  if (relationType === "start_before" || relationType === "finish_before") {
    const isStart = relationType === "start_before";
    const from = isStart ? source.left : source.right;
    const to = isStart ? target.left : target.right;
    const lane = isStart ? Math.min(from, to) - 10 : Math.max(from, to) + 10;
    return toPath([
      { x: from, y: middle(source.row) },
      { x: lane, y: middle(source.row) },
      { x: lane, y: middle(target.row) },
      { x: to, y: middle(target.row) },
    ]);
  }

  const x = target.left + Math.min(10, (target.right - target.left) / 2);
  const end = { x, y: edge(target.row, !isDown) };
  if (source.isInsideOther) {
    const lane = gap(source.row, isDown);
    return toPath([
      { x: source.right, y: edge(source.row, isDown) },
      { x: source.right, y: lane },
      { x, y: lane },
      end,
    ]);
  }
  const start = { x: source.right, y: middle(source.row) };
  if (x > source.right) return toPath([start, { x, y: start.y }, end]);
  const lane = gap(target.row, !isDown);
  return toPath([start, { x: source.right + 10, y: start.y }, { x: source.right + 10, y: lane }, { x, y: lane }, end]);
};

const DAY = 24 * 60 * 60 * 1000;

export const getDaysBetween = (from: string, to: string) =>
  Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / DAY);

/** Says in one sentence what does not fit, e.g. "Starts 5 days before the end of “Painting”." */
export const describeConflict = (
  {
    relation_type,
    source_name,
    days,
    buffer_days,
  }: Pick<TScheduleConflict, "relation_type" | "source_name" | "days" | "buffer_days">,
  target?: string
) => {
  const params = {
    count: days,
    predecessor: source_name ?? localText("a work item in another project"),
    successor: target ?? "",
  };
  const sentence = (alone: string, named: string) => localText(target ? named : alone, params);
  // In the right order, but closer together than planned
  if (buffer_days > 0 && days < (relation_type === "start_before" || relation_type === "finish_before" ? 1 : 0))
    return buffer_days === 1
      ? sentence(
          "There is less than the planned buffer of one day after “{predecessor}”.",
          "Between “{predecessor}” and “{successor}” there is less than the planned buffer of one day."
        )
      : localText(
          target
            ? "Between “{predecessor}” and “{successor}” there are fewer than the {count} planned buffer days."
            : "There are fewer than the {count} planned buffer days after “{predecessor}”.",
          { ...params, count: buffer_days }
        );
  if (relation_type === "start_before")
    return days === 1
      ? sentence(
          "Starts one day before the start of “{predecessor}”.",
          "“{successor}” starts one day before the start of “{predecessor}”."
        )
      : sentence(
          "Starts {count} days before the start of “{predecessor}”.",
          "“{successor}” starts {count} days before the start of “{predecessor}”."
        );
  if (relation_type === "finish_before")
    return days === 1
      ? sentence(
          "Ends one day before the end of “{predecessor}”.",
          "“{successor}” ends one day before the end of “{predecessor}”."
        )
      : sentence(
          "Ends {count} days before the end of “{predecessor}”.",
          "“{successor}” ends {count} days before the end of “{predecessor}”."
        );
  if (days === 0)
    return sentence(
      "Starts on the day on which “{predecessor}” ends.",
      "“{successor}” starts on the day on which “{predecessor}” ends."
    );
  return days === 1
    ? sentence(
        "Starts one day before the end of “{predecessor}”.",
        "“{successor}” starts one day before the end of “{predecessor}”."
      )
    : sentence(
        "Starts {count} days before the end of “{predecessor}”.",
        "“{successor}” starts {count} days before the end of “{predecessor}”."
      );
};

export const describeRelationConflict = (relation: TTimelineRelation, isTargetNamed = false) =>
  describeConflict(
    {
      relation_type: relation.relation_type,
      source_name: relation.source_name,
      buffer_days: relation.buffer_days,
      days:
        relation.source_date && relation.target_date ? getDaysBetween(relation.target_date, relation.source_date) : 0,
    },
    isTargetNamed ? relation.target_name : undefined
  );
