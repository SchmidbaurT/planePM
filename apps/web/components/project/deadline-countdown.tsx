/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { cn, renderFormattedDate } from "@plane/utils";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import {
  getCountdown,
  getNextDeadlines,
  getShortCountdown,
  getUrgency,
  getWeekLabel,
  toLocalISODate,
} from "@/helpers/deadline";
import { useMilestones } from "./milestones";

/** How long until the delivery and the commissioning, next to the name of the project. */
export const DeadlineCountdown = observer(function DeadlineCountdown({
  workspace,
  project,
  onOpen,
}: {
  workspace: string;
  project: string;
  onOpen?: (id: string) => void;
}) {
  const { data } = useMilestones(workspace, project);
  const today = toLocalISODate(new Date());
  const deadlines = getNextDeadlines(data ?? []);
  if (deadlines.length === 0) return null;
  return (
    <div className="hidden min-w-0 items-center gap-1.5 md:flex">
      {deadlines.map((milestone, index) => {
        const urgency = getUrgency(milestone, today);
        const text = getCountdown(milestone, today);
        return (
          <button
            key={milestone.id}
            type="button"
            className={cn("flex items-center gap-1 rounded-sm px-1.5 py-1 text-12 whitespace-nowrap", {
              "hidden min-[1720px]:flex": index > 0,
              "bg-layer-1 text-secondary": urgency === "calm",
              "bg-warning-subtle text-warning-primary": urgency === "soon",
              "bg-danger-subtle text-danger-primary": urgency === "overdue",
            })}
            title={`${text} · ${milestone.name} · ${renderFormattedDate(milestone.target_date)}`}
            aria-label={text}
            disabled={!onOpen}
            onClick={() => onOpen?.(milestone.id)}
          >
            <MilestoneKindIcon kind={milestone.kind} />
            {/* The header is full on small screens, the days alone say enough next to the icon */}
            <span className="min-[1400px]:hidden">{getShortCountdown(milestone, today)}</span>
            <span className="hidden min-[1400px]:inline">{text}</span>
            {urgency !== "overdue" && <span className="hidden 2xl:inline">{getWeekLabel(milestone)}</span>}
          </button>
        );
      })}
    </div>
  );
});
