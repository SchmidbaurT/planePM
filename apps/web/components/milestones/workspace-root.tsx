/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { groupBy, sortBy } from "lodash-es";
import { Link, useSearchParams } from "react-router";
import { Diamond } from "lucide-react";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import { Header } from "@plane/blocks/layout";
import { localText, useTranslation } from "@plane/i18n";
import { cn, renderFormattedDate } from "@plane/utils";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { PageHead } from "@/components/core/page-title";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import { useWorkspaceMilestones } from "@/components/project/milestones";
import { planningInputClass } from "@/components/project/view-controls";
import { getCountdown, getKindLabel, getUrgency, MILESTONE_KINDS, toLocalISODate } from "@/helpers/deadline";
import { getAxis, getPosition, sortByDelivery, STATES } from "@/helpers/milestone-axis";
import { addDays } from "@/helpers/work-calendar";
import { useProject } from "@/hooks/store/use-project";
import { useProjectProfile } from "@/hooks/store/use-project-profile";
import type { TWorkspaceMilestone } from "@/services/project/milestone.service";
import { getStateLabel, getSummary, StateDiamond, TimeAxis, useWidth } from "./axis";

const PERIODS = { "3": 91, "6": 182, "12": 364 } as const;
const isPeriod = (value: string | null): value is keyof typeof PERIODS => !!value && value in PERIODS;

/** The milestones of all projects, one line for each, what has to be delivered next at the top. */
export const WorkspaceMilestonesRoot = observer(function WorkspaceMilestonesRoot({
  workspaceSlug,
}: {
  workspaceSlug: string;
}) {
  const { t } = useTranslation();
  // Everything chosen here is in the address, so that a link shows a colleague the same
  const [params, setParams] = useSearchParams();
  const { data, error } = useWorkspaceMilestones(workspaceSlug);
  const { getProjectById } = useProject();
  const { customers, getCustomerOf } = useProjectProfile();
  const [setElement, width] = useWidth();

  const set = (key: string, value: string | null) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true }
    );
  const state = STATES.find((value) => value === params.get("state"));
  const kind = MILESTONE_KINDS.find((value) => value === params.get("kind"));
  const customerId = params.get("customer");
  const period = params.get("period");
  const months = isPeriod(period) ? period : "6";

  const today = toLocalISODate(new Date());
  const end = addDays(today, PERIODS[months]);
  // What is overdue is shown however long ago it was due, what has been reached only for the last weeks
  const inPeriod = (data ?? []).filter(
    (milestone) =>
      milestone.target_date <= end &&
      (milestone.state !== "reached" || milestone.target_date >= addDays(today, -28)) &&
      (!kind || milestone.kind === kind) &&
      (!customerId || getCustomerOf(milestone.project_id)?.id === customerId) &&
      !!getProjectById(milestone.project_id)
  );
  const shown = inPeriod.filter((milestone) => !state || milestone.state === state);
  const axis = { ...getAxis([...shown.map(({ target_date }) => target_date), addDays(today, -7)], today), end };
  const projects = sortByDelivery(
    Object.entries(groupBy(shown, "project_id")).map(([id, milestones]) => ({ id, milestones }))
  );
  const isFiltered = !!state || !!kind || !!customerId;

  return (
    <>
      <PageHead title={t("planning.milestones")} />
      <AppHeader
        header={
          <Header>
            <Header.LeftItem>
              <Breadcrumbs>
                <Breadcrumbs.Item
                  component={<BreadcrumbLink label={t("planning.milestones")} icon={<Diamond size={16} />} isLast />}
                  isLast
                />
              </Breadcrumbs>
            </Header.LeftItem>
          </Header>
        }
      />
      <ContentWrapper>
        <div className="flex h-full flex-col">
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-subtle px-5 py-2.5">
            {STATES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={state === value}
                className={cn("flex items-center gap-2 rounded-sm border px-2.5 py-1 text-13", {
                  "border-accent-strong bg-accent-subtle text-accent-primary": state === value,
                  "border-subtle text-secondary hover:bg-layer-1": state !== value,
                })}
                onClick={() => set("state", state === value ? null : value)}
              >
                <StateDiamond state={value} className="size-2.5" />
                {getStateLabel(value)}
                <span className="text-12 tabular-nums opacity-70">
                  {inPeriod.filter((milestone) => milestone.state === value).length}
                </span>
              </button>
            ))}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <select
                className={cn(planningInputClass, "w-auto")}
                aria-label={localText("Kind")}
                value={kind ?? ""}
                onChange={(event) => set("kind", event.target.value)}
              >
                <option value="">{localText("All kinds")}</option>
                {MILESTONE_KINDS.map((value) => (
                  <option key={value} value={value}>
                    {getKindLabel(value)}
                  </option>
                ))}
              </select>
              <select
                className={cn(planningInputClass, "w-auto max-w-52")}
                aria-label={localText("Customer")}
                value={customerId ?? ""}
                onChange={(event) => set("customer", event.target.value)}
              >
                <option value="">{localText("All customers")}</option>
                {customers.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                className={cn(planningInputClass, "w-auto")}
                aria-label={localText("Period")}
                value={months}
                onChange={(event) => set("period", event.target.value === "6" ? null : event.target.value)}
              >
                {/* An object lists numbers in their order */}
                {Object.keys(PERIODS).map((value) => (
                  <option key={value} value={value}>
                    {localText("Next {count} months", { count: value })}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {error ? (
            <p role="alert" className="p-5 text-13 text-danger-primary">
              {t("planning.error")}
            </p>
          ) : !data ? (
            <p role="status" className="p-5 text-13 text-secondary">
              {t("loading")}
            </p>
          ) : projects.length === 0 ? (
            <p className="p-5 text-13 text-secondary">
              {isFiltered
                ? localText("No milestones match this selection.")
                : localText("There are no milestones in this period.")}
            </p>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto">
              <div className="flex min-w-[860px]">
                <div className="w-72 shrink-0 border-r border-subtle">
                  <div className="flex h-11 items-end border-b border-subtle px-5 pb-1.5 text-12 text-tertiary">
                    {localText("Project and next delivery")}
                  </div>
                  {projects.map(({ id }) => (
                    <ProjectCell key={id} workspaceSlug={workspaceSlug} projectId={id} milestones={data} />
                  ))}
                </div>
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div ref={setElement}>
                    <TimeAxis axis={axis} width={width}>
                      {projects.map(({ id, milestones }) => (
                        <div key={id} className="relative h-12 border-b border-subtle">
                          {width > 0 &&
                            milestones.map((milestone, index) => {
                              const left = getPosition(axis, milestone.target_date) * width;
                              const next = milestones[index + 1];
                              const space = (next ? getPosition(axis, next.target_date) * width : width) - left;
                              return (
                                <Link
                                  key={milestone.id}
                                  to={`/${workspaceSlug}/projects/${id}/milestones/?milestone=${milestone.id}`}
                                  className="absolute top-1/2 z-[2] flex -translate-y-1/2 items-center gap-1.5 text-11 text-secondary hover:text-accent-primary"
                                  style={{ left: left - 6 }}
                                  title={getSummary(milestone)}
                                  aria-label={getSummary(milestone)}
                                >
                                  <StateDiamond state={milestone.state} />
                                  {space > 76 && (
                                    <span className="flex items-center gap-1 whitespace-nowrap tabular-nums">
                                      <MilestoneKindIcon kind={milestone.kind} size={12} />
                                      {renderFormattedDate(milestone.target_date)?.slice(0, 6)}
                                    </span>
                                  )}
                                </Link>
                              );
                            })}
                        </div>
                      ))}
                    </TimeAxis>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </ContentWrapper>
    </>
  );
});

const ProjectCell = observer(function ProjectCell({
  workspaceSlug,
  projectId,
  milestones,
}: {
  workspaceSlug: string;
  projectId: string;
  milestones: TWorkspaceMilestone[];
}) {
  const { getProjectById } = useProject();
  const project = getProjectById(projectId);
  const today = toLocalISODate(new Date());
  const delivery = sortBy(
    milestones.filter((item) => item.project_id === projectId && item.kind === "delivery" && item.state !== "reached"),
    "target_date"
  ).at(0);
  return (
    <Link
      to={`/${workspaceSlug}/projects/${projectId}/milestones/`}
      className="flex h-12 items-center gap-2.5 border-b border-subtle px-5 text-13 hover:bg-layer-1"
    >
      <span className="grid size-5 shrink-0 place-items-center">
        {project?.logo_props && <Logo logo={project.logo_props} size={16} />}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{project?.name}</span>
        <span
          className={cn("block truncate text-12", {
            "text-tertiary": !delivery || getUrgency(delivery, today) === "calm",
            "text-warning-primary": delivery && getUrgency(delivery, today) === "soon",
            "text-danger-primary": delivery && getUrgency(delivery, today) === "overdue",
          })}
        >
          {delivery ? getCountdown(delivery, today) : localText("No open delivery date")}
        </span>
      </span>
    </Link>
  );
});
