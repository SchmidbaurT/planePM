/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Text, View } from "@react-pdf/renderer";
import { getFormat, getLabels } from "./labels";
import { getWeek } from "./scale";
import type { TProjectPlan } from "./schema";
import { COLOR, styles } from "./styles";

type TCell = { id: string; text: string; width: number | "fill" };

function Row({ cells, isHead }: { cells: TCell[]; isHead?: boolean }) {
  return (
    <View
      wrap={false}
      // The names of the columns are repeated on the next page
      fixed={isHead}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: isHead ? 3.5 : 2.75,
        borderBottomWidth: isHead ? 1 : 0.5,
        borderBottomColor: isHead ? COLOR.ink : COLOR.line,
      }}
    >
      {cells.map(({ id, text, width }) => (
        <Text
          key={id}
          style={{
            ...(width === "fill" ? { flex: 1 } : { width }),
            paddingLeft: 4,
            paddingRight: 6,
            fontSize: isHead ? 8 : 8.5,
            color: isHead ? COLOR.text : COLOR.ink,
          }}
        >
          {text}
        </Text>
      ))}
    </View>
  );
}

const DAY = 82;
const WEEK = 48;
const STATE = 110;

/** Every date once more as text, for those who need to look one up. Tasks have theirs in the schedule. */
export function Dates({ plan }: { plan: TProjectPlan }) {
  const { document, options, milestones, phases } = plan;
  const t = getLabels(document.language);
  const format = getFormat(document.language);
  const day = (value: string | null) => (value ? format.day(value) : "");
  const week = (value: string | null) => (value ? String(getWeek(value)) : "");
  const describe = (state: "done" | "running" | "planned", progress: number | null) =>
    options.shows_progress && state === "running" && progress !== null ? `${t.running}, ${progress} %` : t[state];
  return (
    <View>
      <Text style={styles.heading}>{t.dates}</Text>
      {milestones.length > 0 && (
        <View style={{ marginBottom: 14 }}>
          <Row
            isHead
            cells={[
              { id: "name", text: t.milestones, width: "fill" },
              { id: "date", text: t.date, width: 2 * DAY },
              { id: "week", text: t.week, width: WEEK },
              { id: "state", text: t.state, width: STATE },
            ]}
          />
          {milestones.map((milestone) => (
            <Row
              key={milestone.id}
              cells={[
                { id: "name", text: milestone.name, width: "fill" },
                {
                  id: "date",
                  text: [milestone.date, milestone.end_date].filter(Boolean).map(day).join(" – "),
                  width: 2 * DAY,
                },
                { id: "week", text: week(milestone.date), width: WEEK },
                { id: "state", text: milestone.is_reached ? t.reached : t.open, width: STATE },
              ]}
            />
          ))}
        </View>
      )}
      {phases.length > 0 && (
        <View>
          <Row
            isHead
            cells={[
              { id: "name", text: t.phases, width: "fill" },
              { id: "start", text: t.start, width: DAY },
              { id: "start-week", text: t.week, width: WEEK },
              { id: "end", text: t.end, width: DAY },
              { id: "end-week", text: t.week, width: WEEK },
              { id: "state", text: t.state, width: STATE },
            ]}
          />
          {phases.map((phase) => (
            <Row
              key={phase.id}
              cells={[
                { id: "name", text: phase.name, width: "fill" },
                { id: "start", text: day(phase.start), width: DAY },
                { id: "start-week", text: week(phase.start), width: WEEK },
                { id: "end", text: day(phase.end), width: DAY },
                { id: "end-week", text: week(phase.end), width: WEEK },
                { id: "state", text: describe(phase.state, phase.progress), width: STATE },
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
}
