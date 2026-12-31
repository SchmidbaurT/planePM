/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Link, useSearchParams } from "react-router";
import { getISOWeek, parseISO } from "date-fns";
import { sortBy } from "lodash-es";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Tab, Tabs, TabsList } from "@makeplane/propel/components/tabs";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Logo } from "@plane/blocks/emoji-icon-picker";
import { Header } from "@plane/blocks/layout";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText, useTranslation } from "@plane/i18n";
import type { IBlockUpdateDependencyData, TIssue } from "@plane/types";
import { EIssuesStoreType } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { PageHead } from "@/components/core/page-title";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import { IssuePeekOverview } from "@/components/issues/peek-overview";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { useWorkspaceMilestones } from "@/components/project/milestones";
import { planningInputClass } from "@/components/project/view-controls";
import { getCountdown, getUrgency, toLocalISODate } from "@/helpers/deadline";
import { GROUPINGS, groupIssues, isInPeriod, PERIODS, WITHOUT } from "@/helpers/phase-view";
import type { TGrouping, TPeriod } from "@/helpers/phase-view";
import { getResourceConflict } from "@/helpers/planning";
import { addDays } from "@/helpers/work-calendar";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIssues } from "@/hooks/store/use-issues";
import { useMember } from "@/hooks/store/use-member";
import { usePhase } from "@/hooks/store/use-phase";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUser, useUserPermissions } from "@/hooks/store/user";
import { usePhaseIssues } from "@/hooks/use-all-issues";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
import { PhaseIssueRow } from "./issue-row";
import { PhaseViewTimeline } from "./timeline";

export type TPhaseViewActions = {
  isEditable: (issueId: string) => boolean;
  update: (issueId: string, data: Partial<TIssue>) => Promise<void>;
  updateDates: (updates: IBlockUpdateDependencyData[]) => Promise<void>;
};

type Props = { workspaceSlug: string; phaseId: string };

const PERIOD_LABELS: Record<TPeriod, string> = {
  all: "All open",
  overdue: "Overdue",
  this_week: "This week",
  next_week: "Next week",
};
const GROUPING_LABELS: Record<TGrouping, string> = {
  project: "By project",
  person: "By person",
  due: "By due week",
  none: "Not grouped",
};

const pick = <T extends string>(value: string | null, options: readonly T[]): T =>
  options.find((option) => option === value) ?? options[0];

/** What is still to do in a phase across all projects, for example everything for the final assembly. */
export const PhaseViewRoot = observer(function PhaseViewRoot({ workspaceSlug, phaseId }: Props) {
  const { t } = useTranslation();
  // Everything chosen here is in the address, so that a link shows a colleague the same
  const [params, setParams] = useSearchParams();
  const period = pick(params.get("period"), PERIODS);
  const grouping = pick(params.get("group"), GROUPINGS);
  const isMine = params.get("mine") === "1";
  const isTimeline = params.get("layout") === "timeline";
  const [closed, setClosed] = useState<Set<string>>(new Set());
  // store hooks
  const { getPhaseById, activePhases } = usePhase();
  const { getStateById } = useProjectState();
  const { getProjectById } = useProject();
  const { getUserDetails } = useMember();
  const { data: user } = useUser();
  const { allowPermissions } = useUserPermissions();
  const { issues: projectIssues } = useIssues(EIssuesStoreType.PROJECT);
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  // data
  const { data: issueIds, error } = usePhaseIssues(workspaceSlug, phaseId);
  const { data: milestones } = useWorkspaceMilestones(workspaceSlug);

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

  const phase = getPhaseById(phaseId);
  const today = toLocalISODate(new Date());
  // A work item leaves the page as soon as it is done or moved to another phase
  const open = (issueIds ?? []).flatMap((id) => {
    const issue = getIssueById(id);
    const group = getStateById(issue?.state_id)?.group;
    const isOpen = issue && !issue.archived_at && issue.phase_id === phaseId;
    return isOpen && group !== "completed" && group !== "cancelled" ? [issue] : [];
  });
  // What only sums up others is left out until these are done
  const parents = new Set(open.map(({ parent_id }) => parent_id));
  const single = open.filter(({ id }) => !parents.has(id));
  const own = isMine ? single.filter(({ assignee_ids }) => !!user && assignee_ids.includes(user.id)) : single;
  const shown = own.filter((issue) => isInPeriod(issue, period, today));
  const groups = groupIssues(shown, grouping, (key) => getUserDetails(key)?.display_name ?? "");

  const reportError = (failure: unknown) =>
    setToast({
      type: "error",
      title: t("error"),
      message: getResourceConflict(failure)
        ? t("planning.conflict")
        : localText("The change could not be saved. Please reload the page and try again."),
    });
  const actions: TPhaseViewActions = {
    isEditable: (issueId) =>
      allowPermissions(
        [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
        EUserPermissionsLevel.PROJECT,
        workspaceSlug,
        getIssueById(issueId)?.project_id ?? undefined
      ),
    update: async (issueId, data) => {
      const projectId = getIssueById(issueId)?.project_id;
      if (projectId) await projectIssues.updateIssue(workspaceSlug, projectId, issueId, data).catch(reportError);
    },
    updateDates: async (updates) => {
      const projectId = getIssueById(updates[0]?.id)?.project_id;
      if (projectId) await projectIssues.updateIssueDates(workspaceSlug, updates, projectId).catch(reportError);
    },
  };

  const renderTitle = (key: string) => {
    if (grouping === "person")
      return (
        <span className="truncate font-medium">
          {key === WITHOUT ? localText("Assigned to nobody") : getUserDetails(key)?.display_name}
        </span>
      );
    if (grouping === "due")
      return (
        <span className="truncate font-medium">
          {key === WITHOUT
            ? localText("Without a due date")
            : localText("CW {week} · {from} – {to}", {
                week: getISOWeek(parseISO(key)),
                from: renderFormattedDate(key) ?? "",
                to: renderFormattedDate(addDays(key, 6)) ?? "",
              })}
        </span>
      );
    const project = getProjectById(key);
    const delivery = sortBy(
      milestones?.filter((item) => item.project_id === key && item.kind === "delivery" && !item.completed_at),
      "target_date"
    ).at(0);
    return (
      <>
        {project?.logo_props && (
          <span className="grid size-4 shrink-0 place-items-center">
            <Logo logo={project.logo_props} size={14} />
          </span>
        )}
        <span className="truncate font-medium">{project?.name}</span>
        {delivery && (
          <span
            className={cn("flex shrink-0 items-center gap-1 text-12", {
              "text-tertiary": getUrgency(delivery, today) === "calm",
              "text-warning-primary": getUrgency(delivery, today) === "soon",
              "text-danger-primary": getUrgency(delivery, today) === "overdue",
            })}
            title={`${delivery.name} · ${renderFormattedDate(delivery.target_date)}`}
          >
            <MilestoneKindIcon kind="delivery" />
            <span className={cn({ "hidden 2xl:inline": isTimeline })}>{getCountdown(delivery, today)}</span>
          </span>
        )}
      </>
    );
  };

  const isUnknown = !phase && activePhases.length > 0;
  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROJECT}>
      <PageHead title={phase?.name} />
      <AppHeader
        header={
          <Header>
            <Header.LeftItem>
              <Breadcrumbs>
                <Breadcrumbs.Item
                  component={
                    <BreadcrumbLink
                      label={phase?.name ?? t("planning.phases")}
                      icon={phase && <PhaseBadge phase={phase} />}
                      isLast
                    />
                  }
                  isLast
                />
              </Breadcrumbs>
            </Header.LeftItem>
            <Header.RightItem>
              <Tabs value={isTimeline ? "timeline" : "list"} variant="contained" stretch="auto">
                <TabsList aria-label={localText("View")}>
                  <Tab value="list" label={localText("List")} onClick={() => set("layout", null)} />
                  <Tab value="timeline" label={t("planning.timeline")} onClick={() => set("layout", "timeline")} />
                </TabsList>
              </Tabs>
            </Header.RightItem>
          </Header>
        }
      />
      <ContentWrapper>
        <div className="flex h-full flex-col">
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-subtle px-5 py-2.5">
            {PERIODS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={period === value}
                className={cn("flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-13", {
                  "border-accent-strong bg-accent-subtle text-accent-primary": period === value,
                  "border-subtle text-secondary hover:bg-layer-1": period !== value,
                })}
                onClick={() => set("period", value === "all" ? null : value)}
              >
                {localText(PERIOD_LABELS[value])}
                <span className="text-12 tabular-nums opacity-70">
                  {own.filter((issue) => isInPeriod(issue, value, today)).length}
                </span>
              </button>
            ))}
            <label className="ml-2 flex cursor-pointer items-center gap-1.5 text-13 text-secondary">
              <input
                type="checkbox"
                checked={isMine}
                onChange={(event) => set("mine", event.target.checked ? "1" : null)}
              />
              {localText("Assigned to me")}
            </label>
            <select
              className={cn(planningInputClass, "ml-auto w-auto")}
              aria-label={localText("Grouping")}
              value={grouping}
              onChange={(event) => set("group", event.target.value === GROUPINGS[0] ? null : event.target.value)}
            >
              {GROUPINGS.map((value) => (
                <option key={value} value={value}>
                  {localText(GROUPING_LABELS[value])}
                </option>
              ))}
            </select>
          </div>
          {isUnknown ? (
            <p className="p-5 text-13 text-secondary">
              {localText("This phase does not exist any more.")}{" "}
              <Link className="text-accent-primary hover:underline" to={`/${workspaceSlug}/`}>
                {t("home.title")}
              </Link>
            </p>
          ) : error ? (
            <p role="alert" className="p-5 text-13 text-danger-primary">
              {t("planning.error")}
            </p>
          ) : !issueIds || !phase ? (
            <p role="status" className="p-5 text-13 text-secondary">
              {t("loading")}
            </p>
          ) : shown.length === 0 ? (
            <p className="p-5 text-13 text-secondary">
              {open.length === 0
                ? localText("Nothing is left to do in this phase.")
                : localText("No tasks match this selection.")}
            </p>
          ) : isTimeline ? (
            <div className="min-h-0 flex-1">
              <PhaseViewTimeline
                workspaceSlug={workspaceSlug}
                color={phase.color}
                groups={groups}
                hasGroups={grouping !== "none"}
                renderTitle={renderTitle}
                actions={actions}
              />
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {groups.map(({ key, issues }) => {
                const isOpen = !closed.has(key);
                return (
                  <section key={key}>
                    {grouping !== "none" && (
                      <button
                        type="button"
                        className="sticky top-0 z-[1] flex w-full items-center gap-2 border-b border-subtle bg-layer-1 px-5 py-2 text-left text-13"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setClosed((previous) => {
                            const next = new Set(previous);
                            if (!next.delete(key)) next.add(key);
                            return next;
                          })
                        }
                      >
                        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        {renderTitle(key)}
                        <span className="text-12 text-tertiary">{issues.length}</span>
                      </button>
                    )}
                    {isOpen &&
                      issues.map(({ id }) => (
                        <PhaseIssueRow
                          key={id}
                          workspaceSlug={workspaceSlug}
                          issueId={id}
                          isProjectShown={grouping !== "project"}
                          actions={actions}
                        />
                      ))}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </ContentWrapper>
      <IssuePeekOverview />
    </IssuesStoreContext.Provider>
  );
});
