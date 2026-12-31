/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { AlertCircle, AlertTriangle, CheckCircle2, Circle } from "lucide-react";
import { observer } from "mobx-react";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import { localText } from "@plane/i18n";
import type { TPortfolioProject, TProjectHealth } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import { describeReason } from "@/components/milestones/axis";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { getCountdown, getShortCountdown, getUrgency, toLocalISODate } from "@/helpers/deadline";
import { getProjectKindLabel } from "@/helpers/project-details";
import { getKindIcon, isKindLogo } from "@/helpers/project-symbol";
import { usePhase } from "@/hooks/store/use-phase";
import { useProject } from "@/hooks/store/use-project";
import { useProjectProfile } from "@/hooks/store/use-project-profile";

type TTaskReason = Extract<TProjectHealth["reasons"][number], { issues: unknown }>;

export const describeTaskReason = ({ kind, count }: TTaskReason): string => {
  if (kind === "tasks_overdue")
    return count === 1 ? localText("1 task is overdue") : localText("{count} tasks are overdue", { count });
  if (kind === "tasks_conflict")
    return count === 1
      ? localText("1 task starts before its predecessor is done")
      : localText("{count} tasks start before their predecessors are done", { count });
  return count === 1 ? localText("1 task is blocked") : localText("{count} tasks are blocked", { count });
};

type TMilestoneProblem = Extract<TProjectHealth["reasons"][number], { name: string }>;

export const describeMilestoneReason = ({ kind, name, reason }: TMilestoneProblem): string => {
  if (kind === "milestone_overdue") return localText("“{name}” is overdue", { name });
  if (kind === "buffer_used") return localText("The buffer before “{name}” is used up.", { name });
  return [localText("“{name}” is at risk", { name }), reason && describeReason(reason)].filter(Boolean).join(": ");
};

const describeHealth = ({ level, reasons }: TProjectHealth): string => {
  if (level === "done") return localText("Everything is done");
  if (level === "green") return localText("Everything is on schedule");
  return reasons
    .map((item) => {
      if ("name" in item) return describeMilestoneReason(item);
      return describeTaskReason(item);
    })
    .join("\n");
};

/** The traffic light of a project. Every colour has a sign of its own, the reasons are in the tooltip. */
export function HealthIcon({ health, size = 15 }: { health: TProjectHealth; size?: number }) {
  if (!health.level) return <span style={{ width: size }} className="shrink-0" />;
  const Icon = { red: AlertTriangle, yellow: AlertCircle, green: Circle, done: CheckCircle2 }[health.level];
  const title = describeHealth(health);
  return (
    <span role="img" title={title} aria-label={title} className="shrink-0">
      <Icon
        size={size}
        className={cn({
          "text-danger-primary": health.level === "red",
          "text-warning-primary": health.level === "yellow",
          "fill-current text-success-primary": health.level === "green",
          "text-success-primary": health.level === "done",
        })}
      />
    </span>
  );
}

/** A project in two lines: what it is, and how far it has come */
export const ProjectSummary = observer(function ProjectSummary({
  project,
  onSelect,
}: {
  project: TPortfolioProject;
  onSelect: () => void;
}) {
  const { getProjectById } = useProject();
  const { getProfile, getCustomerOf } = useProjectProfile();
  const { getPhaseById } = usePhase();
  const today = toLocalISODate(new Date());
  // The logo of the customer comes with the project from the store
  const logo = getProjectById(project.id)?.logo_props;
  const { number_switchgear, number_systems, approved_at, kind } = getProfile(project.id);
  const KindIcon = getKindIcon(kind);
  const phase = getPhaseById(project.current_phase_id);
  const delivery = project.next_delivery;
  const numbers = [number_switchgear, number_systems].filter(Boolean);
  return (
    <button
      type="button"
      className="flex min-w-0 flex-1 items-center gap-2 text-left"
      aria-label={project.name}
      title={[
        project.name,
        kind && getProjectKindLabel(kind),
        getCustomerOf(project.id)?.name,
        ...numbers,
        phase && localText("Current phase: {name}", { name: phase.name }),
        delivery && `${getCountdown(delivery, today)} (${renderFormattedDate(delivery.target_date)})`,
        approved_at
          ? localText("Approved on {date}", { date: renderFormattedDate(approved_at) ?? "" })
          : localText("Approval open"),
      ]
        .filter(Boolean)
        .join("\n")}
      onClick={onSelect}
    >
      <span className="grid size-5 shrink-0 place-items-center">{logo && <Logo logo={logo} size={16} />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-medium">{project.name}</span>
          {KindIcon && !isKindLogo(logo) && (
            <KindIcon className="size-3.5 shrink-0 text-tertiary" aria-label={getProjectKindLabel(kind)} />
          )}
          {approved_at && <CheckCircle2 size={12} className="shrink-0 text-success-primary" />}
        </span>
        <span className="flex items-center gap-1.5 text-11 text-tertiary">
          {phase && <PhaseBadge phase={phase} />}
          <span className="truncate">{numbers[0] ?? project.identifier}</span>
          {delivery && (
            <span
              className={cn("ml-auto flex shrink-0 items-center gap-1", {
                "text-warning-primary": getUrgency(delivery, today) === "soon",
                "text-danger-primary": getUrgency(delivery, today) === "overdue",
              })}
            >
              <MilestoneKindIcon kind="delivery" size={12} />
              {getShortCountdown(delivery, today)}
            </span>
          )}
        </span>
      </span>
    </button>
  );
});
