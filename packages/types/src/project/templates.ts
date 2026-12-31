/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TMilestoneKind } from "../planning";
import type { IProject } from "./projects";

export type TProjectTemplate = {
  id: string;
  name: string;
  description: string;
  source_project_id: string | null;
  source_project_name: string;
  is_shared: boolean;
  created_by: string | null;
  created_at: string;
  base_date: string | null;
  counts: {
    issues: number;
    modules: number;
    cycles: number;
    pages: number;
    requirements: number;
    relations: number;
    milestones?: number;
  };
  project_defaults: Partial<IProject>;
};

/** Either the first day or the delivery */
export type TTemplateDates = { template_start_date: string } | { template_delivery_date: string };

export type TTemplatePreview =
  | { start_date: null }
  | {
      start_date: string;
      end_date: string;
      is_in_past: boolean;
      phases: { id: string; start_date: string; end_date: string }[];
      milestones: { name: string; kind: TMilestoneKind; date: string }[];
      broken_dependencies: number;
      /** The first few of them */
      resource_conflicts: { resource: string; start_date: string; end_date: string }[];
      resource_conflict_count: number;
    };

export type TProjectTemplateInput = {
  name: string;
  description: string;
  source_project_id: string;
  is_shared: boolean;
};
