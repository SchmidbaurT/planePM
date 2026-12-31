/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** What happens to the work items that depend on one whose dates change. */
export type TDateChangeMode = "ask" | "move" | "warn";

export type TDateUpdate = { id: string; start_date?: string | null; target_date?: string | null };

/** A work item with its dates before and after a change. */
export type TScheduleItem = {
  id: string;
  name: string;
  sequence_id: number;
  old_start_date: string | null;
  old_target_date: string | null;
  start_date: string | null;
  target_date: string | null;
};

export type TScheduleChange = TScheduleItem & {
  /** relation: its predecessor moves, parent: moves along with its parent, children: goes on covering them */
  reason: "relation" | "parent" | "children";
  because: string | null;
};

export type TScheduleConflict = {
  relation_type: string;
  source_id: string | null;
  /** Empty when the work item belongs to a project the person cannot see */
  source_name: string | null;
  target_id: string | null;
  target_name: string | null;
  days: number;
  /** Working days that should pass in between */
  buffer_days: number;
};

export type TScheduleResult = {
  saved: boolean;
  changes: TScheduleChange[];
  conflicts: TScheduleConflict[];
  deliveries: { name: string; target_date: string; days: number }[];
  /** Deliveries whose buffer the change uses up further */
  buffers: { name: string; days: number; used: number }[];
  is_circular: boolean;
  /** Only while nothing has been saved */
  resource_conflict?: { code: string; date?: string; resource_id?: string } | null;
  resource_conflict_alone?: TScheduleResult["resource_conflict"];
  /** Everything that has been saved */
  items?: TScheduleItem[];
};

export type TScheduleRequest = {
  updates: TDateUpdate[];
  followers: "ask" | "all" | "none";
  expected?: TDateUpdate[];
  current?: TDateUpdate[];
};
