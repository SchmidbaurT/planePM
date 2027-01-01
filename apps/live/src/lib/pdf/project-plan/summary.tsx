/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Image, Text, View } from "@react-pdf/renderer";
import { getFormat, getLabels } from "./labels";
import type { TFormat, TLabels } from "./labels";
import { getWeek } from "./scale";
import type { TPlanPhase, TProjectPlan } from "./schema";
import { COLOR, DISPLAY, getTint, styles } from "./styles";

const NEXT_DATES = 5;

const withWeek = (day: string, t: TLabels, format: TFormat) => `${format.day(day)}, ${t.week} ${getWeek(day)}`;

/** Technical data like on the plate of a cabinet */
function Plate({ plan }: { plan: TProjectPlan }) {
  const { project, document } = plan;
  const t = getLabels(document.language);
  const format = getFormat(document.language);
  const rows = [
    [t.number_switchgear, project.number_switchgear],
    [t.number_systems, project.number_systems],
    [t.kind, t.kinds[project.kind as keyof TLabels["kinds"]] ?? ""],
    [t.corrosion, project.corrosion],
    [t.color, project.color_ral && `RAL ${project.color_ral}`],
    [t.approval, project.approved_on ? t.approved_on(format.day(project.approved_on)) : t.not_approved],
    [t.lead, project.lead],
  ].filter(([, value]) => value);
  return (
    <View style={{ borderWidth: 1, borderColor: COLOR.strongLine }}>
      {rows.map(([label, value], index) => (
        <View
          key={label}
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            paddingVertical: 5,
            paddingHorizontal: 9,
            borderTopWidth: index === 0 ? 0 : 0.5,
            borderTopColor: COLOR.line,
          }}
        >
          <Text style={{ color: COLOR.text }}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

/** What is being worked on, or else what comes next */
const getStatus = (phases: TPlanPhase[], t: TLabels): [string, string] => {
  const running = phases.filter(({ state }) => state === "running").map(({ name }) => name);
  if (running.length > 0) return [t.current, running.join(", ")];
  const next = phases.find(({ state }) => state === "planned");
  if (!next) return [t.status, phases.length > 0 ? t.finished : t.not_started];
  return phases.some(({ state }) => state === "done") ? [t.next, next.name] : [t.status, t.not_started];
};

/** All phases side by side, with what is done in dark */
function PhaseStrip({ plan }: { plan: TProjectPlan }) {
  const { phases, options, document } = plan;
  const t = getLabels(document.language);
  const format = getFormat(document.language);
  return (
    <View>
      <Text style={styles.heading}>{t.phases}</Text>
      <View style={{ flexDirection: "row", gap: 4 }}>
        {phases.map((phase) => {
          const done = phase.state === "done" ? 100 : (phase.progress ?? 0);
          const color = phase.color;
          return (
            <View key={phase.id} style={{ flex: 1, flexBasis: 0 }}>
              <View style={{ height: 8, backgroundColor: getTint(color) }}>
                {(options.shows_progress || phase.state === "done") && done > 0 && (
                  <View style={{ height: 8, width: `${done}%`, backgroundColor: color }} />
                )}
              </View>
              <Text
                hyphenationCallback={(word) => [word]}
                style={{
                  marginTop: 5,
                  fontSize: phases.length > 8 && document.page_size === "A4" ? 7 : 8,
                  fontWeight: phase.state === "running" ? 600 : 400,
                }}
              >
                {phase.name}
              </Text>
              <Text style={{ marginTop: 2, fontSize: 7, color: COLOR.text }}>{t[phase.state]}</Text>
              {phase.end && (
                <Text style={{ marginTop: 1, fontSize: 7, color: COLOR.text }}>{format.day(phase.end)}</Text>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** The first page answers what a customer asks first: when is it delivered, and where does it stand today */
export function Summary({ plan }: { plan: TProjectPlan }) {
  const { customer, project, document, options, phases, milestones } = plan;
  const t = getLabels(document.language);
  const format = getFormat(document.language);
  const [statusLabel, status] = getStatus(phases, t);
  const delivery =
    milestones.find(({ kind, is_reached }) => kind === "delivery" && !is_reached) ??
    milestones.findLast(({ kind }) => kind === "delivery");
  const next = milestones.filter(({ id, is_reached }) => !is_reached && id !== delivery?.id).slice(0, NEXT_DATES);
  return (
    <View style={{ flex: 1, justifyContent: "space-between" }}>
      <View style={{ flexDirection: "row", gap: 40 }}>
        <View style={{ flex: 1.25 }}>
          {customer.logo && (
            // oxlint-disable-next-line jsx-a11y/alt-text -- a picture in a PDF has no alt text here
            <Image
              src={customer.logo}
              style={{ height: 46, width: 170, marginBottom: 14, objectFit: "contain", objectPositionX: 0 }}
            />
          )}
          {customer.name !== "" && <Text style={{ fontSize: 11, color: COLOR.text }}>{customer.name}</Text>}
          <Text
            hyphenationCallback={(word) => [word]}
            style={{
              fontFamily: DISPLAY,
              fontWeight: 700,
              fontSize: project.name.length > 40 ? 24 : 32,
              lineHeight: 1.1,
              marginTop: 4,
              marginBottom: 18,
              letterSpacing: -0.4,
            }}
          >
            {project.name}
          </Text>
          <Plate plan={plan} />
        </View>
        <View style={{ flex: 1 }}>
          {delivery && (
            <View style={{ borderLeftWidth: 3, borderLeftColor: COLOR.red, paddingLeft: 12, marginBottom: 20 }}>
              <Text style={{ color: COLOR.text }}>{delivery.name}</Text>
              <Text style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 30, color: COLOR.red, marginTop: 3 }}>
                {format.day(delivery.date)}
              </Text>
              <Text style={{ color: COLOR.text, marginTop: 2 }}>
                {`${t.week} ${getWeek(delivery.date)}${delivery.is_reached ? `, ${t.reached}` : ""}`}
              </Text>
            </View>
          )}
          <Text style={{ color: COLOR.text }}>{statusLabel}</Text>
          <Text style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 15, marginTop: 3 }}>{status}</Text>
          {options.shows_progress && project.progress !== null && (
            <View style={{ marginTop: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                <Text style={{ color: COLOR.text }}>{t.progress}</Text>
                <Text style={styles.value}>{`${project.progress} %`}</Text>
              </View>
              <View style={{ height: 6, backgroundColor: COLOR.line }}>
                <View style={{ height: 6, width: `${project.progress}%`, backgroundColor: COLOR.dark }} />
              </View>
            </View>
          )}
          <Text style={{ ...styles.heading, marginTop: 22, marginBottom: 4 }}>{t.next_dates}</Text>
          {next.length === 0 && <Text style={{ color: COLOR.text, marginTop: 4 }}>{t.no_dates}</Text>}
          {next.map((milestone) => (
            <View
              key={milestone.id}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                gap: 12,
                paddingVertical: 4.5,
                borderTopWidth: 0.5,
                borderTopColor: COLOR.line,
              }}
            >
              <Text style={{ flex: 1 }}>{milestone.name}</Text>
              <Text style={styles.value}>{withWeek(milestone.date, t, format)}</Text>
            </View>
          ))}
        </View>
      </View>
      {phases.length > 0 && <PhaseStrip plan={plan} />}
    </View>
  );
}
