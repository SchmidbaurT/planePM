/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { Document, Image, Page, renderToBuffer, Text, View } from "@react-pdf/renderer";
import { SCHMIDBAUR_LOGO } from "../project-plan/logo";
import { getWeek } from "../project-plan/scale";
import { clean, COLOR, DISPLAY, MARGIN, styles } from "../project-plan/styles";
import { describeChanges, describeGaps, describeProblem, LEVELS, showDay } from "./describe";
import type { TMeeting, TMeetingProject } from "./schema";

export { meetingSchema } from "./schema";

const LIGHT = { red: "#bc0c11", yellow: "#b8790a", green: "#2f7a3b", done: "#989ea6" };
const LINE = { borderBottomWidth: 0.5, borderBottomColor: COLOR.line };

const keepWords = (word: string) => [word];

function Level({ level }: { level: TMeetingProject["level"] }) {
  if (!level) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4 }}>
      <View style={{ width: 7, height: 7, borderRadius: level === "green" ? 3.5 : 0, backgroundColor: LIGHT[level] }} />
      <Text style={{ fontSize: 8, color: LIGHT[level] }}>{LEVELS[level]}</Text>
    </View>
  );
}

type TColumn = { id: string; title: string; width: number | "fill" };

const getCell = (width: TColumn["width"]) => ({ ...(width === "fill" ? { flex: 1 } : { width }), paddingRight: 8 });

function Table({ columns, rows }: { columns: TColumn[]; rows: { id: string; cells: Record<string, ReactNode> }[] }) {
  return (
    <View>
      <View style={{ flexDirection: "row", paddingBottom: 3, borderBottomWidth: 1, borderBottomColor: COLOR.ink }}>
        {columns.map(({ id, title, width }) => (
          <Text key={id} style={{ ...styles.label, ...getCell(width) }}>
            {title}
          </Text>
        ))}
      </View>
      {rows.map(({ id, cells }) => (
        <View key={id} wrap={false} style={{ flexDirection: "row", paddingVertical: 4, fontSize: 8.5, ...LINE }}>
          {columns.map((column) => (
            <View key={column.id} style={getCell(column.width)}>
              {typeof cells[column.id] === "string" ? (
                <Text hyphenationCallback={keepWords}>{cells[column.id]}</Text>
              ) : (
                cells[column.id]
              )}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: 18 }}>
      <Text style={{ ...styles.heading, marginBottom: 6 }} minPresenceAhead={50}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function List({
  title,
  items,
}: {
  title: string;
  items: { id: string; text: string; note?: string; color?: string }[];
}) {
  if (items.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", marginTop: 5 }}>
      <Text style={{ width: 92, color: COLOR.text, fontSize: 8.5 }}>{title}</Text>
      <View style={{ flex: 1, gap: 2.5 }}>
        {items.map(({ id, text, note, color }) => (
          <View key={id} style={{ flexDirection: "row", gap: 8, fontSize: 8.5 }}>
            <Text hyphenationCallback={keepWords} style={{ flex: 1, color: color ?? COLOR.ink }}>
              {text}
            </Text>
            {note ? <Text style={{ width: 110, textAlign: "right", color: COLOR.text }}>{note}</Text> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

const withIds = (texts: string[]) => texts.map((text) => ({ id: text, text }));

const isWorthAPart = ({ problems, note, topics, decisions, changes, gaps }: TMeetingProject) =>
  problems.length + topics.length + decisions.length + (changes?.dates.length ?? 0) > 0 ||
  note !== "" ||
  gaps.is_delivery_missing ||
  gaps.without_people.length > 0;

function ProjectPart({ project }: { project: TMeetingProject }) {
  const facts = [project.customer_name, project.project_number, project.lead_name].filter(Boolean).join(", ");
  const upcoming = project.upcoming.map(({ kind, name, date, end_date, people, supplier }) => ({
    id: `${kind}-${name}-${date}`,
    text:
      kind === "external_returns"
        ? `„${name}“ kommt zurück${supplier ? ` (${supplier})` : ""}`
        : kind === "milestone"
          ? `Meilenstein „${name}“`
          : `„${name}“ beginnt${people.length > 0 ? ` (${people.join(", ")})` : ""}`,
    note: [date, end_date]
      .filter((day, index, days) => day && days.indexOf(day) === index)
      .map(showDay)
      .join(" – "),
  }));
  // Only a long part may go over the end of a page
  const isShort = project.problems.length + project.decisions.length + upcoming.length + project.topics.length <= 25;
  return (
    <View wrap={!isShort} style={{ marginTop: 14, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLOR.strongLine }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }} minPresenceAhead={40}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 11.5 }}>{project.name}</Text>
          <Text style={{ fontSize: 8, color: COLOR.text, marginTop: 1.5 }}>{facts}</Text>
        </View>
        <Level level={project.level} />
      </View>
      <List
        title="Zu besprechen"
        items={project.problems.map((problem) => ({
          id: `${problem.kind}-${problem.name}-${problem.follower?.name ?? ""}`,
          text: describeProblem(problem),
          note: problem.people.join(", "),
          color: problem.is_red ? COLOR.red : undefined,
        }))}
      />
      <List title="Geändert" items={withIds(describeChanges(project))} />
      <List title="Stand" items={project.note ? [{ id: "note", text: project.note }] : []} />
      <List
        title="Themen"
        items={project.topics.map(({ text, created_by_name, is_done }) => ({
          id: text,
          text: is_done ? `${text} (erledigt)` : text,
          note: created_by_name,
        }))}
      />
      <List
        title="Beschlüsse"
        items={project.decisions.map(({ name, people, date, is_done, is_overdue }) => ({
          id: `${name}-${date}`,
          text: is_done ? `${name} (erledigt)` : is_overdue ? `${name} (überfällig)` : name,
          note: [people.join(", "), showDay(date)].filter(Boolean).join(", "),
        }))}
      />
      <List title="Fehlt im Plan" items={withIds(describeGaps(project))} />
      <List title="Nächste 14 Tage" items={upcoming} />
    </View>
  );
}

const getDelivery = ({ delivery, changes }: TMeetingProject) => {
  if (!delivery) return "fehlt";
  const moved = changes?.dates.find(({ kind, after }) => kind === "date" && after === delivery.date);
  return moved?.before ? `${showDay(delivery.date)}\n(vorher ${showDay(moved.before)})` : showDay(delivery.date);
};

const getProgress = ({ progress, changes }: TMeetingProject) => {
  if (progress === null) return "";
  const before = changes?.progress_before ?? null;
  const step = before === null ? 0 : progress - before;
  return step === 0 ? `${progress} %` : `${progress} % (${step > 0 ? "+" : ""}${step})`;
};

function MeetingDocument({ meeting }: { meeting: TMeeting }) {
  const { projects, topics } = meeting;
  const title = meeting.is_minutes ? "Besprechungsprotokoll" : "Besprechungsunterlage";
  const decisions = projects.flatMap((project) =>
    project.decisions.filter(({ is_done }) => !is_done).map((decision) => ({ decision, project: project.name }))
  );
  const facts = [
    ["Teilnehmer", meeting.participants],
    ["Letzte Besprechung", showDay(meeting.last_date)],
    ["Abgeschlossen von", meeting.closed_by_name],
  ].filter(([, value]) => value);
  return (
    <Document
      title={`${title} KW ${getWeek(meeting.date)}, ${showDay(meeting.date)}`}
      author="Schmidbaur"
      language="de"
    >
      <Page size="A4" style={{ ...styles.page, paddingTop: 84, paddingBottom: 48 }}>
        <View
          fixed
          style={{
            position: "absolute",
            top: 24,
            left: MARGIN,
            right: MARGIN,
            height: 46,
            flexDirection: "row",
            justifyContent: "space-between",
            borderBottomWidth: 1,
            borderBottomColor: COLOR.ink,
          }}
        >
          <View>
            <Text style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 15 }}>{title}</Text>
            <Text style={{ color: COLOR.text, marginTop: 3 }}>
              {`KW ${getWeek(meeting.date)}, ${showDay(meeting.date)}, intern`}
            </Text>
          </View>
          {/* oxlint-disable-next-line jsx-a11y/alt-text -- a picture in a PDF has no alt text here */}
          <Image src={SCHMIDBAUR_LOGO} style={{ width: 114, height: 34 }} />
        </View>
        {facts.map(([label, value]) => (
          <View key={label} style={{ flexDirection: "row", marginBottom: 2 }}>
            <Text style={{ width: 92, color: COLOR.text }}>{label}</Text>
            <Text style={{ flex: 1 }}>{value}</Text>
          </View>
        ))}
        <Section title="Alle Projekte">
          <Table
            columns={[
              { id: "level", title: "Ampel", width: 62 },
              { id: "name", title: "Projekt", width: "fill" },
              { id: "phase", title: "Stufe", width: 92 },
              { id: "progress", title: "Fortschritt", width: 66 },
              { id: "delivery", title: "Liefertermin", width: 92 },
              { id: "problems", title: "Offen", width: 40 },
            ]}
            rows={projects.map((project) => ({
              id: `${project.name}-${project.project_number}`,
              cells: {
                level: <Level level={project.level} />,
                name: project.name,
                phase: project.phase_name,
                progress: getProgress(project),
                delivery: getDelivery(project),
                problems: project.problems.length > 0 ? String(project.problems.length) : "",
              },
            }))}
          />
        </Section>
        {decisions.length > 0 && (
          <Section title="Offene Beschlüsse">
            <Table
              columns={[
                { id: "name", title: "Was", width: "fill" },
                { id: "project", title: "Projekt", width: 140 },
                { id: "people", title: "Wer", width: 90 },
                { id: "date", title: "Bis", width: 88 },
              ]}
              rows={decisions.map(({ decision: { name, people, date, is_overdue }, project }) => ({
                id: `${project}-${name}-${date}`,
                cells: {
                  name,
                  project,
                  people: people.join(", "),
                  date: (
                    <Text style={{ color: is_overdue ? COLOR.red : COLOR.ink }}>
                      {is_overdue ? `${showDay(date)}\nüberfällig` : showDay(date)}
                    </Text>
                  ),
                },
              }))}
            />
          </Section>
        )}
        {topics.length > 0 && (
          <Section title="Allgemeine Themen">
            {topics.map(({ text, created_by_name, is_done }) => (
              <View key={text} style={{ flexDirection: "row", paddingVertical: 3.5, fontSize: 8.5, ...LINE }}>
                <Text style={{ flex: 1 }}>{is_done ? `${text} (erledigt)` : text}</Text>
                <Text style={{ width: 110, textAlign: "right", color: COLOR.text }}>{created_by_name}</Text>
              </View>
            ))}
          </Section>
        )}
        {projects.filter(isWorthAPart).map((project) => (
          <ProjectPart key={`${project.name}-${project.project_number}`} project={project} />
        ))}
        <View fixed style={{ ...styles.footer, left: MARGIN, right: MARGIN }}>
          <Text>{`Erstellt ${showDay(meeting.created.date)}, ${meeting.created.time} Uhr`}</Text>
          <Text render={({ pageNumber, totalPages }) => `Seite ${pageNumber} von ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export const renderMeeting = (meeting: TMeeting): Promise<Buffer> =>
  renderToBuffer(<MeetingDocument meeting={clean(meeting)} />);
