/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { getISOWeek, parseISO } from "date-fns";
import { localText } from "@plane/i18n";
import type { TMeeting, TMeetingProblem, TMeetingProject, TMilestoneReason, TProjectHealth } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";

const showDay = (day: string | null | undefined) => (day ? (renderFormattedDate(day) ?? "") : "");

export const getWeekName = (day: string) => localText("CW {week}", { week: getISOWeek(parseISO(day)) });

const describeMilestoneReason = ({ kind, issue, days, waits_for }: TMilestoneReason) => {
  if (kind === "dependency")
    return localText("“{name}” starts before “{other}” is done", { name: issue.name, other: waits_for?.name ?? "" });
  return localText("“{name}” ends on {date}, {count} days after this date", {
    name: issue.name,
    date: showDay(issue.target_date),
    count: days ?? 0,
  });
};

/** What is wrong, in one sentence that can be read out */
export const describeProblem = (problem: TMeetingProblem): string => {
  const { kind, days, buffer } = problem;
  const name = problem.supplier ? `${problem.name} (${problem.supplier})` : problem.name;
  const late = days === 1 ? localText("one day overdue") : localText("{count} days overdue", { count: days ?? 0 });
  switch (kind) {
    case "milestone_overdue":
    case "task_overdue":
    case "external_overdue":
    case "decision_overdue":
      return `${name}: ${late}`;
    case "milestone_at_risk":
      return [localText("{name} is at risk", { name }), problem.reason && describeMilestoneReason(problem.reason)]
        .filter(Boolean)
        .join(": ");
    case "buffer": {
      const params = { name, left: (buffer?.days ?? 0) - (buffer?.used ?? 0), days: buffer?.days ?? 0 };
      return localText("{name}: {left} of {days} days of buffer left", params);
    }
    case "task_blocked":
      return localText("{name} is blocked", { name });
    case "external_too_late":
      return localText("{name} comes back on {date}, but “{other}” is to start on {start}", {
        name,
        date: showDay(problem.date),
        other: problem.follower?.name ?? "",
        start: showDay(problem.follower?.date),
      });
    case "task_conflict":
      return localText("{name} starts on {date}, but “{other}” is not done before {end}", {
        name,
        date: showDay(problem.date),
        other: problem.waits_for?.name ?? "",
        end: showDay(problem.waits_for?.date),
      });
  }
};

export const getProblemLabel = (kind: TMeetingProblem["kind"]) =>
  localText(
    {
      milestone_overdue: "Milestone",
      milestone_at_risk: "Milestone",
      buffer: "Buffer",
      task_blocked: "Blocked",
      task_overdue: "Task",
      decision_overdue: "Decision",
      task_conflict: "Order of work",
      external_overdue: "External work",
      external_too_late: "External work",
    }[kind]
  );

export const getLevelName = (level: TProjectHealth["level"]) =>
  localText(
    { red: "Critical", yellow: "Watch out", green: "On schedule", done: "Done", none: "Not planned yet" }[
      level ?? "none"
    ]
  );

/** How far the project has come since the last meeting, e.g. 12 or -3 */
export const getProgressStep = ({ progress, changes }: TMeetingProject) =>
  progress === null || !changes || changes.progress_before === null ? 0 : progress - changes.progress_before;

/** The date the delivery had at the last meeting, if it has moved */
export const getFormerDelivery = ({ delivery, changes }: TMeetingProject) =>
  changes?.dates.find(({ kind, after }) => kind === "date" && after === delivery?.date)?.before ?? null;

/** Nothing to talk about: these can be gone through in one go */
export const isQuiet = ({ health, problems, topics, decisions, gaps, changes }: TMeetingProject) =>
  (health.level === "green" || health.level === "done" || health.level === null) &&
  problems.length === 0 &&
  topics.every(({ is_done }) => is_done) &&
  decisions.every(({ is_done }) => is_done) &&
  !gaps.is_delivery_missing &&
  gaps.without_people.length === 0 &&
  (changes?.dates.length ?? 0) === 0;

export const countAll = ({ projects, topics }: TMeeting) => {
  const decisions = projects.flatMap((project) => project.decisions.filter(({ is_done }) => !is_done));
  return {
    critical: projects.filter(({ health }) => health.level === "red").length,
    warnings: projects.filter(({ health }) => health.level === "yellow").length,
    problems: projects.reduce((sum, project) => sum + project.problems.length, 0),
    decisions: decisions.length,
    lateDecisions: decisions.filter(({ is_overdue }) => is_overdue).length,
    topics: [...topics, ...projects.flatMap((project) => project.topics)].filter(({ is_done }) => !is_done).length,
    discussed: projects.filter(({ is_discussed }) => is_discussed).length,
  };
};
