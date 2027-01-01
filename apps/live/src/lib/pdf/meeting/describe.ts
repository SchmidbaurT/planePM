/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { getFormat } from "../project-plan/labels";
import type { TMeetingProblem, TMeetingProject } from "./schema";

/** The minutes stay in the company, so there is only one language */
const format = getFormat("de");
export const showDay = (day: string | null) => (day ? format.day(day) : "");

export const LEVELS = {
  red: "kritisch",
  yellow: "aufpassen",
  green: "im Plan",
  done: "fertig",
} as const;

const countDays = (days: number) => (days === 1 ? "1 Tag" : `${days} Tage`);
const since = (days: number | null) => (days === 1 ? "seit 1 Tag" : `seit ${days} Tagen`);

const describeReason = ({ reason }: TMeetingProblem) => {
  if (!reason) return "";
  if (reason.kind === "late") return `: „${reason.name}“ endet ${countDays(reason.days ?? 0)} danach`;
  return `: „${reason.name}“ beginnt, bevor „${reason.waits_for}“ fertig ist`;
};

export const describeProblem = (problem: TMeetingProblem): string => {
  const { kind, name, days, supplier, follower, waits_for, buffer } = problem;
  const from = supplier ? ` (${supplier})` : "";
  switch (kind) {
    case "milestone_overdue":
      return `Meilenstein „${name}“ ist ${since(days)} überfällig`;
    case "milestone_at_risk":
      return `Meilenstein „${name}“ ist gefährdet${describeReason(problem)}`;
    case "buffer":
      return `Puffer vor „${name}“: noch ${(buffer?.days ?? 0) - (buffer?.used ?? 0)} von ${buffer?.days === 1 ? "1 Tag" : `${buffer?.days} Tagen`}`;
    case "task_blocked":
      return `„${name}“ ist blockiert`;
    case "external_overdue":
      return `Fremdarbeit „${name}“${from} ist ${since(days)} überfällig`;
    case "external_too_late":
      return `Fremdarbeit „${name}“${from} kommt am ${showDay(problem.date)} zurück, „${follower?.name}“ soll aber schon am ${showDay(follower?.date ?? null)} beginnen`;
    case "task_conflict":
      return `„${name}“ beginnt am ${showDay(problem.date)}, „${waits_for?.name}“ ist aber erst am ${showDay(waits_for?.date ?? null)} fertig`;
    case "decision_overdue":
      return `Beschluss „${name}“ ist ${since(days)} überfällig`;
    default:
      return `„${name}“ ist ${since(days)} überfällig`;
  }
};

export const describeChanges = ({ changes, progress }: TMeetingProject): string[] => {
  if (!changes) return [];
  if (changes.is_new) return ["Neu seit der letzten Besprechung"];
  const list = changes.dates.map(({ name, kind, before, after }) => {
    if (kind === "added") return `${name}: neu, ${showDay(after)}`;
    if (kind === "removed") return `${name}: entfallen`;
    return `${name}${kind === "end" ? ", Ende" : ""}: ${showDay(before) || "ohne Termin"}, jetzt ${showDay(after) || "ohne Termin"}`;
  });
  if (changes.progress_before !== null && progress !== null && progress !== changes.progress_before)
    list.push(`Fortschritt: ${changes.progress_before} %, jetzt ${progress} %`);
  if (changes.reached.length > 0) list.push(`Erreicht: ${changes.reached.join(", ")}`);
  if (changes.finished.length > 0) list.push(`Erledigt: ${changes.finished.join(", ")}`);
  return list;
};

export const describeGaps = ({ gaps }: TMeetingProject): string[] => {
  const list = [];
  if (gaps.is_delivery_missing) list.push("Kein Liefertermin eingetragen");
  if (gaps.without_people.length > 0)
    list.push(`Beginnt bald, aber niemand ist zuständig: ${gaps.without_people.join(", ")}`);
  if (gaps.without_dates.length > 0) list.push(`Ohne Termin: ${gaps.without_dates.join(", ")}`);
  return list;
};
