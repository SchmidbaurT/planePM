/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** A stage every project of a workspace runs through, such as design or painting. */
export type TPhase = {
  id: string;
  name: string;
  short_name: string;
  color: string;
  sort_order: number;
  /** Switched off phases stay on the work items that have them, but can no longer be chosen. */
  is_active: boolean;
};

/** What a project plans for a phase. A phase without one is needed and has no dates yet. */
export type TProjectPhase = {
  phase_id: string;
  start_date: string | null;
  end_date: string | null;
  owner_id: string | null;
  is_needed: boolean;
};
