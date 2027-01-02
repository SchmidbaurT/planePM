/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { z } from "zod";

const day = z.iso.date();

/**
 * Everything that can be in the plan for a customer. The API puts it together field by field, and whatever is not
 * named here is refused, so that nothing internal can slip in later.
 */
export const projectPlanSchema = z.strictObject({
  document: z.strictObject({
    id: z.string(),
    /** None for a draft */
    revision: z.string().nullable(),
    date: day,
    time: z.string(),
    timezone: z.string(),
    language: z.enum(["de", "en"]),
    page_size: z.enum(["A3", "A4"]),
    company_line: z.string(),
  }),
  options: z.strictObject({
    shows_progress: z.boolean(),
  }),
  project: z.strictObject({
    name: z.string(),
    number_switchgear: z.string(),
    number_systems: z.string(),
    kind: z.string(),
    corrosion: z.string(),
    color_ral: z.string(),
    approved_on: day.nullable(),
    lead: z.string(),
    progress: z.number().nullable(),
  }),
  customer: z.strictObject({
    name: z.string(),
    /** As a data URL */
    logo: z.string().nullable(),
  }),
  phases: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
      start: day.nullable(),
      end: day.nullable(),
      progress: z.number().nullable(),
      state: z.enum(["done", "running", "planned"]),
    })
  ),
  tasks: z.array(
    z.strictObject({
      phase_id: z.string().nullable(),
      number: z.string(),
      name: z.string(),
      level: z.number().int().min(0),
      start: day.nullable(),
      end: day.nullable(),
      progress: z.number(),
      state: z.enum(["done", "running", "planned"]),
    })
  ),
  milestones: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      kind: z.enum(["standard", "delivery", "commissioning", "visit"]),
      date: day,
      end_date: day.nullable(),
      is_reached: z.boolean(),
    })
  ),
  revisions: z.array(
    z.strictObject({
      revision: z.string(),
      date: day,
      reason: z.string(),
      changes: z.array(
        z.strictObject({
          name: z.string(),
          kind: z.enum(["date", "start", "end", "added", "removed"]),
          before: day.nullable(),
          after: day.nullable(),
        })
      ),
    })
  ),
});

export type TProjectPlan = z.infer<typeof projectPlanSchema>;
export type TPlanPhase = TProjectPlan["phases"][number];
export type TPlanTask = TProjectPlan["tasks"][number];
export type TPlanMilestone = TProjectPlan["milestones"][number];
export type TPlanRevision = TProjectPlan["revisions"][number];
