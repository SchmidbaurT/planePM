/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Link, useNavigate } from "react-router";
import useSWR from "swr";
import { localText, useTranslation } from "@plane/i18n";
import type { THomeWidgetProps, TPortfolioProject } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import { describeReason, getSummary, StateDiamond } from "@/components/milestones/axis";
import { describeTaskReason, HealthIcon, ProjectSummary } from "@/components/portfolio/project-summary";
import { useWorkspaceMilestones } from "@/components/project/milestones";
import { getCountdown, toLocalISODate } from "@/helpers/deadline";
import { formatProgressOrDash } from "@/helpers/issue-progress";
import { addDays } from "@/helpers/work-calendar";
import { useProject } from "@/hooks/store/use-project";
import { useUser } from "@/hooks/store/user";
import { planningService } from "@/services/planning.service";
import { NothingToDo, PlanningWidget } from "./frame";

const SHOWN = 6;
const DAYS = 30;

/** All projects with their state, the next delivery at the top. Both widgets below use the same answer. */
function useProjectStates(workspaceSlug: string) {
  const { data: user } = useUser();
  return useSWR(user ? ["portfolio", workspaceSlug, user.id, "home"] : null, () =>
    planningService.portfolio(workspaceSlug, { sort: "delivery" })
  );
}

function More({ count, href }: { count: number; href: string }) {
  if (count <= 0) return null;
  return (
    <Link to={href} className="block px-4 py-2 text-12 text-accent-primary hover:underline">
      {localText("{count} more", { count })}
    </Link>
  );
}

const RANK = { red: 0, yellow: 1, green: 2, done: 3 };

/** What needs someone to act, each with its reason */
export const AttentionWidget = observer(function AttentionWidget({ workspaceSlug }: THomeWidgetProps) {
  const { t } = useTranslation();
  const { data, error } = useProjectStates(workspaceSlug);
  const projects = (data?.results ?? []).filter(({ health }) => health.level === "red" || health.level === "yellow");
  projects.sort((a, b) => RANK[a.health.level ?? "done"] - RANK[b.health.level ?? "done"]);
  const link = (project: TPortfolioProject, issueId: string) =>
    `/${workspaceSlug}/projects/${project.id}/issues/${issueId}/`;
  return (
    <PlanningWidget
      title={t("planning.attention")}
      href={`/${workspaceSlug}/projects/timeline`}
      isLoading={!data}
      error={error}
    >
      {projects.length === 0 ? (
        <NothingToDo>{localText("All projects are on schedule.")}</NothingToDo>
      ) : (
        <>
          {projects.slice(0, SHOWN).map((project) => (
            <div key={project.id} className="flex gap-2.5 border-b border-subtle px-4 py-2.5 text-13 last:border-b-0">
              <span className="mt-0.5">
                <HealthIcon health={project.health} />
              </span>
              <div className="min-w-0">
                <Link
                  to={`/${workspaceSlug}/projects/${project.id}/plan`}
                  className="font-medium hover:text-accent-primary"
                >
                  {project.name}
                </Link>
                <ul className="mt-0.5 space-y-0.5 text-12 text-secondary">
                  {project.health.reasons.map((reason) =>
                    "issues" in reason ? (
                      <li key={reason.kind}>
                        {describeTaskReason(reason)}:{" "}
                        {reason.issues.map((issue, index) => (
                          <span key={issue.id}>
                            {index > 0 && ", "}
                            <Link to={link(project, issue.id)} className="text-primary hover:text-accent-primary">
                              {issue.name}
                            </Link>
                          </span>
                        ))}
                        {reason.count > reason.issues.length && " …"}
                      </li>
                    ) : (
                      <li key={reason.id}>
                        <Link
                          to={`/${workspaceSlug}/projects/${project.id}/milestones/?milestone=${reason.id}`}
                          className="text-primary hover:text-accent-primary"
                        >
                          {reason.kind === "milestone_overdue"
                            ? localText("“{name}” is overdue", { name: reason.name })
                            : localText("“{name}” is at risk", { name: reason.name })}
                        </Link>
                        {reason.reason && <>: {describeReason(reason.reason)}</>}
                      </li>
                    )
                  )}
                </ul>
              </div>
            </div>
          ))}
          <More count={projects.length - SHOWN} href={`/${workspaceSlug}/projects/timeline`} />
        </>
      )}
    </PlanningWidget>
  );
});

export const ProjectOverviewWidget = observer(function ProjectOverviewWidget({ workspaceSlug }: THomeWidgetProps) {
  const { currentLocale } = useTranslation();
  const navigate = useNavigate();
  const { data, error } = useProjectStates(workspaceSlug);
  // What is finished does not need a place here
  const projects = (data?.results ?? []).filter(({ health }) => health.level !== "done");
  const href = `/${workspaceSlug}/projects/timeline`;
  return (
    <PlanningWidget title={localText("Projects at a glance")} href={href} isLoading={!data} error={error}>
      {projects.length === 0 ? (
        <NothingToDo>{localText("There are no open projects.")}</NothingToDo>
      ) : (
        <>
          {projects.slice(0, SHOWN).map((project) => (
            <div
              key={project.id}
              className="flex items-center gap-3 border-b border-subtle px-4 py-1.5 text-13 last:border-b-0 hover:bg-layer-1"
            >
              <ProjectSummary
                project={project}
                onSelect={() => void navigate(`/${workspaceSlug}/projects/${project.id}/plan`)}
              />
              <span className="w-10 shrink-0 text-right text-12 text-secondary tabular-nums">
                {formatProgressOrDash(project.progress, currentLocale)}
              </span>
              <HealthIcon health={project.health} />
            </div>
          ))}
          <More count={projects.length - SHOWN} href={href} />
        </>
      )}
    </PlanningWidget>
  );
});

/** Deliveries, commissionings and visits of the next days, from all projects */
export const UpcomingDatesWidget = observer(function UpcomingDatesWidget({ workspaceSlug }: THomeWidgetProps) {
  const { data, error } = useWorkspaceMilestones(workspaceSlug);
  const { getProjectById } = useProject();
  const today = toLocalISODate(new Date());
  const milestones = (data ?? [])
    .filter(
      ({ kind, state, target_date, end_date }) =>
        kind !== "standard" &&
        state !== "reached" &&
        (end_date ?? target_date) >= today &&
        target_date <= addDays(today, DAYS)
    )
    .slice();
  milestones.sort((a, b) => a.target_date.localeCompare(b.target_date));
  const href = `/${workspaceSlug}/milestones/`;
  return (
    <PlanningWidget
      title={localText("Dates of the next {count} days", { count: DAYS })}
      href={href}
      isLoading={!data}
      error={error}
    >
      {milestones.length === 0 ? (
        <NothingToDo>
          {localText("No delivery, commissioning or visit in the next {count} days.", { count: DAYS })}
        </NothingToDo>
      ) : (
        <>
          {milestones.slice(0, SHOWN).map((milestone) => (
            <Link
              key={milestone.id}
              to={`/${workspaceSlug}/projects/${milestone.project_id}/milestones/?milestone=${milestone.id}`}
              title={getSummary(milestone)}
              className="flex items-center gap-2.5 border-b border-subtle px-4 py-2 text-13 last:border-b-0 hover:bg-layer-1"
            >
              <span className="w-20 shrink-0 tabular-nums">{renderFormattedDate(milestone.target_date)}</span>
              <MilestoneKindIcon kind={milestone.kind} className="text-tertiary" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{getProjectById(milestone.project_id)?.name}</span>
                <span className="block truncate text-11 text-tertiary">{getCountdown(milestone, today)}</span>
              </span>
              <StateDiamond state={milestone.state} className="size-2.5 shrink-0" />
            </Link>
          ))}
          <More count={milestones.length - SHOWN} href={href} />
        </>
      )}
    </PlanningWidget>
  );
});
