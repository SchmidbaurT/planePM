/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { z } from "zod";

const day = z.iso.date();
const buffer = z.strictObject({ days: z.number(), used: z.number().nullable() }).nullable();

const topicSchema = z.strictObject({ text: z.string(), created_by_name: z.string(), is_done: z.boolean() });

const problemSchema = z.strictObject({
  kind: z.enum([
    "milestone_overdue",
    "milestone_at_risk",
    "buffer",
    "task_blocked",
    "task_overdue",
    "decision_overdue",
    "task_conflict",
    "external_overdue",
    "external_too_late",
  ]),
  name: z.string(),
  people: z.array(z.string()),
  date: day.nullable(),
  /** Since then, and below zero until then */
  days: z.number().nullable(),
  is_red: z.boolean(),
  supplier: z.string().nullable(),
  follower: z.strictObject({ name: z.string(), date: day.nullable() }).nullable(),
  waits_for: z.strictObject({ name: z.string(), date: day.nullable() }).nullable(),
  buffer,
  reason: z
    .strictObject({
      kind: z.enum(["late", "dependency"]),
      name: z.string(),
      days: z.number().nullable(),
      waits_for: z.string().nullable(),
    })
    .nullable(),
});

const projectSchema = z.strictObject({
  name: z.string(),
  customer_name: z.string(),
  project_number: z.string(),
  phase_name: z.string(),
  lead_name: z.string(),
  progress: z.number().nullable(),
  level: z.enum(["red", "yellow", "green", "done"]).nullable(),
  delivery: z.strictObject({ date: day, buffer }).nullable(),
  /** None before the first meeting */
  changes: z
    .strictObject({
      is_new: z.boolean(),
      dates: z.array(
        z.strictObject({
          name: z.string(),
          kind: z.enum(["date", "start", "end", "added", "removed"]),
          before: day.nullable(),
          after: day.nullable(),
        })
      ),
      reached: z.array(z.string()),
      finished: z.array(z.string()),
      progress_before: z.number().nullable(),
    })
    .nullable(),
  problems: z.array(problemSchema),
  gaps: z.strictObject({
    without_people: z.array(z.string()),
    without_dates: z.array(z.string()),
    is_delivery_missing: z.boolean(),
  }),
  upcoming: z.array(
    z.strictObject({
      kind: z.enum(["milestone", "task_starts", "external_returns"]),
      name: z.string(),
      date: day,
      end_date: day.nullable(),
      people: z.array(z.string()),
      supplier: z.string().nullable(),
    })
  ),
  decisions: z.array(
    z.strictObject({
      name: z.string(),
      people: z.array(z.string()),
      date: day.nullable(),
      is_done: z.boolean(),
      is_overdue: z.boolean(),
      is_new: z.boolean(),
    })
  ),
  topics: z.array(topicSchema),
  note: z.string(),
  is_discussed: z.boolean(),
});

/** What the API sends for a meeting: its minutes once it is closed, and before that the same as a handout */
export const meetingSchema = z.strictObject({
  is_minutes: z.boolean(),
  number: z.number(),
  date: day,
  last_date: day.nullable(),
  participants: z.string(),
  closed_by_name: z.string(),
  created: z.strictObject({ date: day, time: z.string() }),
  topics: z.array(topicSchema),
  projects: z.array(projectSchema),
});

export type TMeeting = z.infer<typeof meetingSchema>;
export type TMeetingProject = TMeeting["projects"][number];
export type TMeetingProblem = TMeetingProject["problems"][number];
