/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { renderFormattedDate } from "@plane/utils";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import type { TProjectMilestone } from "@/services/project/milestone.service";
import { MilestoneTimelineMarker } from "./milestones";

/** The milestones as rows at the top of a timeline. */
export const getMilestoneRows = (milestones: TProjectMilestone[] | undefined, onOpen: (id: string) => void) =>
  milestones?.map((milestone) => ({
    id: milestone.id,
    sidebar: (
      <button
        type="button"
        className="min-w-0 text-left text-12"
        onClick={() => onOpen(milestone.id)}
        title={`${milestone.name} · ${milestone.owner_name} · ${renderFormattedDate(milestone.target_date)}`}
      >
        <span className="flex items-center gap-1.5 font-medium">
          <MilestoneKindIcon kind={milestone.kind} className="text-tertiary" />
          <span className="truncate">{milestone.name}</span>
        </span>
        <span className="block truncate text-10 text-secondary">
          {milestone.owner_name} ·{" "}
          {[milestone.target_date, milestone.end_date]
            .filter(Boolean)
            .map((date) => renderFormattedDate(date))
            .join(" – ")}
        </span>
      </button>
    ),
    chart: <MilestoneTimelineMarker milestone={milestone} onOpen={() => onOpen(milestone.id)} />,
  }));
