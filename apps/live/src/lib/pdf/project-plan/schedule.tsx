/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment } from "react";
import type { ReactElement, ReactNode } from "react";
import { Path, Svg, Text, View } from "@react-pdf/renderer";
import { getFormat, getLabels } from "./labels";
import type { TFormat } from "./labels";
import { getPlanDays, getScale, placeMilestones, splitRows } from "./scale";
import type { TPlacedMilestone, TScale } from "./scale";
import type { TPlanMilestone, TPlanPhase, TPlanTask, TProjectPlan } from "./schema";
import { COLOR, DISPLAY, getTint, styles } from "./styles";

const ROW = { phase: 21, task: 15.5 };
const AXIS = 40;
const LANE = 12;
const LEGEND = 24;
const HEADING = 24;
const COLUMNS = { name: 196, day: 50 };
const DAY_CELL = { width: COLUMNS.day, fontSize: 7 };
const INDENT = 9;
/** Rows grow up to this where the plan is short, so that it fills its page */
const MAX_STRETCH = 1.5;
/** and get a little smaller where that saves a page */
const MIN_STRETCH = 0.85;
const LABEL_SIZE = 7;

type TRow = {
  id: string;
  isPhase: boolean;
  height: number;
  name: string;
  number: string;
  level: number;
  start: string | null;
  end: string | null;
  progress: number | null;
  color: string;
};

const getRows = (plan: TProjectPlan): TRow[] => {
  const t = getLabels(plan.document.language);
  const color = (phase?: TPlanPhase) => phase?.color ?? COLOR.dark;
  const toRow = (task: TPlanTask, index: number, phase?: TPlanPhase): TRow => ({
    id: `${phase?.id}-${index}`,
    isPhase: false,
    height: ROW.task,
    name: task.name,
    number: task.number,
    level: task.level,
    start: task.start,
    end: task.end,
    progress: task.progress,
    color: color(phase),
  });
  const rows = plan.phases.flatMap((phase) => [
    {
      ...phase,
      isPhase: true,
      height: ROW.phase,
      number: "",
      level: 0,
      progress: phase.state === "done" ? 100 : phase.progress,
      color: color(phase),
    },
    ...plan.tasks.filter((task) => task.phase_id === phase.id).map((task, index) => toRow(task, index, phase)),
  ]);
  const others = plan.tasks.filter((task) => task.phase_id === null);
  if (others.length === 0) return rows;
  const name = { id: "others", isPhase: true, height: ROW.phase, name: t.without_phase, number: "", level: 0 };
  return [
    ...rows,
    { ...name, start: null, end: null, progress: null, color: COLOR.dark },
    ...others.map((task, index) => toRow(task, index)),
  ];
};

function Diamond({ milestone, size = 7 }: { milestone: Pick<TPlanMilestone, "kind" | "is_reached">; size?: number }) {
  const color = milestone.kind === "delivery" ? COLOR.red : COLOR.ink;
  const half = size / 2;
  return (
    <Svg width={size + 1} height={size + 1} viewBox={`-0.5 -0.5 ${size + 1} ${size + 1}`}>
      <Path
        d={`M${half} 0L${size} ${half}L${half} ${size}L0 ${half}Z`}
        stroke={color}
        strokeWidth={1}
        fill={milestone.is_reached ? color : COLOR.white}
      />
    </Svg>
  );
}

function Axis({ scale, plan }: { scale: TScale; plan: TProjectPlan }) {
  const t = getLabels(plan.document.language);
  const format = getFormat(plan.document.language);
  const cell = { position: "absolute" as const, fontSize: 7.5 };
  return (
    <View style={{ height: AXIS, width: scale.width }}>
      {scale.years.map(({ year, x, width }) => (
        <Text key={year} style={{ ...cell, left: x + 3, top: 1, width, fontFamily: DISPLAY, fontWeight: 600 }}>
          {width > 24 ? year : ""}
        </Text>
      ))}
      {scale.months.map(({ day, x, width }) => (
        <Text key={day} style={{ ...cell, left: x + 3, top: 14, width, maxLines: 1 }}>
          {width > 48 ? format.month(day) : width > 18 ? format.shortMonth(day) : ""}
        </Text>
      ))}
      {scale.weeks.map(({ day, week, x, isLabeled }) => (
        <Fragment key={day}>
          <View
            style={{
              position: "absolute",
              left: x,
              top: isLabeled ? 27 : 36,
              width: 0.5,
              height: isLabeled ? 13 : 4,
              backgroundColor: COLOR.strongLine,
            }}
          />
          {isLabeled && x + 14 < scale.width && (
            <Text style={{ ...cell, left: x + 2, top: 28, fontSize: 6.5, color: COLOR.text }}>{week}</Text>
          )}
        </Fragment>
      ))}
      <Text
        style={{
          position: "absolute",
          right: scale.width + 6,
          top: 28,
          width: 60,
          textAlign: "right",
          fontSize: 6.5,
          color: COLOR.text,
        }}
      >
        {t.week}
      </Text>
    </View>
  );
}

const Line = ({ x, top, height, color, width = 0.75 }: Record<"x" | "top" | "height", number> & TLineStyle) => (
  <View
    style={{ position: "absolute", left: x - width / 2, top, width, height, backgroundColor: color ?? COLOR.ink }}
  />
);
type TLineStyle = { color?: string; width?: number };

function Bar({ row, scale, showsProgress }: { row: TRow; scale: TScale; showsProgress: boolean }) {
  if (!row.start || !row.end) return null;
  const left = scale.at(row.start);
  const width = Math.max(1.5, scale.after(row.end) - left);
  const height = row.height * (row.isPhase ? 0.43 : 0.36);
  const done = showsProgress ? (row.progress ?? 0) : 0;
  return (
    <View
      style={{
        position: "absolute",
        left,
        top: (row.height - height) / 2,
        width,
        height,
        backgroundColor: showsProgress ? getTint(row.color) : row.color,
      }}
    >
      {done > 0 && <View style={{ width: `${done}%`, height, backgroundColor: row.color }} />}
    </View>
  );
}

const box = (color: string) => <View style={{ width: 14, height: 6, backgroundColor: color }} />;

function Legend({ plan }: { plan: TProjectPlan }) {
  const t = getLabels(plan.document.language);
  const format = getFormat(plan.document.language);
  const items: [ReactNode, string][] = [
    ...((plan.options.shows_progress
      ? [
          [box(COLOR.dark), t.legend_done],
          [box(getTint(COLOR.dark)), t.legend_open],
        ]
      : [[box(COLOR.dark), t.legend_bar]]) as [ReactNode, string][]),
    [<Diamond key="open" milestone={{ kind: "standard", is_reached: false }} />, t.legend_milestone],
    [<Diamond key="reached" milestone={{ kind: "standard", is_reached: true }} />, t.legend_reached],
    [<Diamond key="delivery" milestone={{ kind: "delivery", is_reached: false }} />, t.legend_delivery],
    [
      <View key="today" style={{ width: 2, height: 8, backgroundColor: COLOR.ink }} />,
      `${t.as_of} ${format.day(plan.document.date)}`,
    ],
  ];
  return (
    <View style={{ flexDirection: "row", gap: 16, paddingTop: 9, height: LEGEND }}>
      {items.map(([symbol, label]) => (
        <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          {symbol}
          <Text style={{ fontSize: 7.5, color: COLOR.text }}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const getMilestoneLabel = ({ name, date, end_date }: TPlanMilestone, format: TFormat) =>
  `${name} ${format.shortDay(date)}${end_date ? `–${format.shortDay(end_date)}` : ""}`;

function MilestoneNames({ placed, width, format }: { placed: TPlacedMilestone[]; width: number; format: TFormat }) {
  return (
    <>
      {placed.map((milestone) => (
        <View
          key={milestone.id}
          style={{
            position: "absolute",
            ...(milestone.side === "right" ? { left: milestone.x - 4 } : { right: width - milestone.x - 4 }),
            top: milestone.lane * LANE + 1,
            height: LANE - 1,
            flexDirection: milestone.side === "right" ? "row" : "row-reverse",
            alignItems: "center",
            gap: 3,
          }}
        >
          <Diamond milestone={milestone} />
          {milestone.hasName && (
            <Text
              style={{
                fontSize: LABEL_SIZE,
                fontWeight: milestone.kind === "delivery" ? 600 : 400,
                color: milestone.kind === "delivery" ? COLOR.red : COLOR.ink,
              }}
            >
              {getMilestoneLabel(milestone, format)}
            </Text>
          )}
        </View>
      ))}
    </>
  );
}

type Props = {
  plan: TProjectPlan;
  width: number;
  height: number;
  wrapPage: (key: string, children: ReactNode) => ReactElement;
};

/** The plan as bars, on as many pages as it needs. Dates and milestones are repeated on each of them. */
export function Schedule({ plan, width, height: pageHeight, wrapPage }: Props) {
  const t = getLabels(plan.document.language);
  const format = getFormat(plan.document.language);
  const rows = getRows(plan);
  const left = COLUMNS.name + 2 * COLUMNS.day;
  const scale = getScale(getPlanDays(plan), width - left);
  if (!scale) return null;
  const { placed, lanes } = placeMilestones(
    plan.milestones,
    scale,
    (milestone) => getMilestoneLabel(milestone, format).length * LABEL_SIZE * 0.55 + 14
  );
  const top = AXIS + lanes * LANE + 6;
  const available = pageHeight - HEADING - top - LEGEND;
  const needed = rows.reduce((sum, { height }) => sum + height, 0);
  const fitting = Math.min(MAX_STRETCH, available / needed);
  const stretch = fitting >= MIN_STRETCH ? fitting : 1;
  const pages = splitRows(
    rows.map((row) => ({ ...row, height: row.height * stretch })),
    available
  );
  const numberWidth = Math.max(0, ...rows.map(({ number }) => number.length)) * 4.2;
  const today = plan.document.date;
  const hasToday = today >= scale.from && today <= scale.to;
  return (
    <>
      {pages.map((page, pageIndex) => {
        const height = page.reduce((sum, row) => sum + row.height, 0);
        return wrapPage(
          `schedule-${pageIndex}`,
          <View>
            <Text style={{ ...styles.heading, height: HEADING - 8 }}>
              {pageIndex === 0 ? t.schedule : `${t.schedule} (${t.continued})`}
            </Text>
            <View style={{ flexDirection: "row", position: "relative" }}>
              <View style={{ width: left }}>
                <View style={{ height: top, flexDirection: "row", alignItems: "flex-end", paddingBottom: 4 }}>
                  <Text style={{ ...styles.label, width: COLUMNS.name }}>{t.name}</Text>
                  <Text style={{ ...styles.label, width: COLUMNS.day }}>{t.start}</Text>
                  <Text style={{ ...styles.label, width: COLUMNS.day }}>{t.end}</Text>
                </View>
                {page.map((row) => (
                  <View
                    key={row.id}
                    style={{
                      height: row.height,
                      flexDirection: "row",
                      alignItems: "center",
                      borderTopWidth: 0.5,
                      borderTopColor: row.isPhase ? COLOR.strongLine : COLOR.line,
                    }}
                  >
                    <View
                      style={{
                        width: COLUMNS.name,
                        paddingLeft: row.isPhase ? 0 : row.level * INDENT,
                        paddingRight: 8,
                        flexDirection: "row",
                        gap: 5,
                      }}
                    >
                      {row.number !== "" && (
                        <Text style={{ minWidth: numberWidth, fontSize: 7, color: COLOR.text, marginTop: 1 }}>
                          {row.number}
                        </Text>
                      )}
                      <Text
                        style={{
                          flex: 1,
                          fontSize: row.isPhase ? 9 : 8,
                          fontWeight: row.isPhase ? 600 : 400,
                          maxLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {row.name}
                      </Text>
                    </View>
                    <Text style={DAY_CELL}>{row.start ? format.day(row.start) : ""}</Text>
                    <Text style={DAY_CELL}>{row.end ? format.day(row.end) : ""}</Text>
                  </View>
                ))}
              </View>
              <View style={{ width: scale.width, height: top + height }}>
                <Axis scale={scale} plan={plan} />
                {scale.months.map(({ day, x }) => (
                  <Fragment key={day}>
                    <Line x={x} top={12} height={AXIS - 12} color={COLOR.line} width={0.5} />
                    <Line x={x} top={top} height={height} color={COLOR.line} width={0.5} />
                  </Fragment>
                ))}
                <Line x={scale.width} top={top} height={height} color={COLOR.line} width={0.5} />
                {hasToday && <Line x={scale.at(today)} top={top} height={height} color={COLOR.ink} width={1.5} />}
                {placed.map(({ id, x, lane, kind }) => (
                  <Line
                    key={id}
                    x={x}
                    top={AXIS + lane * LANE + 10}
                    height={top + height - AXIS - lane * LANE - 10}
                    color={kind === "delivery" ? COLOR.red : COLOR.strongLine}
                    width={kind === "delivery" ? 1.25 : 0.5}
                  />
                ))}
                <View style={{ position: "absolute", top: AXIS, left: 0, width: scale.width }}>
                  <MilestoneNames placed={placed} width={scale.width} format={format} />
                </View>
                <View style={{ position: "absolute", top, left: 0, width: scale.width }}>
                  {page.map((row) => (
                    <View
                      key={row.id}
                      style={{
                        height: row.height,
                        borderTopWidth: 0.5,
                        borderTopColor: row.isPhase ? COLOR.strongLine : COLOR.line,
                      }}
                    >
                      <Bar row={row} scale={scale} showsProgress={plan.options.shows_progress} />
                    </View>
                  ))}
                </View>
              </View>
            </View>
            <Legend plan={plan} />
          </View>
        );
      })}
    </>
  );
}
