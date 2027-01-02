/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react";
import { usePathname } from "next/navigation";
import { Link } from "react-router";
import useSWR from "swr";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast, UNDO_TIMEOUT } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText, useTranslation } from "@plane/i18n";
import type { IBlockUpdateData, IBlockUpdateDependencyData, TIssue } from "@plane/types";
import { EIssuesStoreType, GANTT_TIMELINE_TYPE } from "@plane/types";
// components
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { BLOCK_HEIGHT } from "@/components/gantt-chart/constants";
import { TimeLineTypeContext } from "@/components/gantt-chart/contexts";
import { TimelineDeadlines } from "@/components/gantt-chart/deadlines";
import { TimelineDependencies } from "@/components/gantt-chart/dependencies";
import { GanttChartRoot } from "@/components/gantt-chart/root";
import { IssuesSidebarBlock } from "@/components/gantt-chart/sidebar/issues/block";
import { IssueGanttBlock, IssueTimelineHierarchyContext } from "@/components/issues/issue-layouts/gantt/blocks";
import { CreateUpdateIssueModal } from "@/components/issues/issue-modal/modal";
import { IssuePeekOverview } from "@/components/issues/peek-overview";
import { MilestoneKindFilter, useShownMilestones } from "@/components/milestones/kind-filter";
import { getMilestoneRows } from "@/components/project/milestone-rows";
import { useMilestones } from "@/components/project/milestones";
import { ProjectHead } from "@/components/project-head/project-head";
// helpers
import {
  getMovedAlong,
  getPhaseIdOfRow,
  getPhaseRowId,
  getPhaseSummary,
  getPlanRows,
  isPhaseRow,
} from "@/helpers/phase-plan";
import type { TPhaseSummary, TPlanIssue } from "@/helpers/phase-plan";
import { getShownProgress } from "@/helpers/issue-progress";
import { getResourceConflict } from "@/helpers/planning";
import { toLocalISODate } from "@/helpers/deadline";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIssues } from "@/hooks/store/use-issues";
import { usePhase } from "@/hooks/store/use-phase";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
import { useAllIssues } from "@/hooks/use-all-issues";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
import { useTimeLineChart } from "@/hooks/use-timeline-chart";
import { useWorkCalendar } from "@/hooks/use-work-calendar";
import type { IPlanTimeLineStore } from "@/store/timeline/plan-timeline.store";
// local imports
import { AgreedPeriods } from "./agreed-periods";
import { PhasePlanHeader } from "./header";
import { HiddenPhases } from "./hidden-phases";
import { NO_PHASE_COLOR, PhaseBar } from "./phase-bar";
import { PhasePlanDialog } from "./phase-plan-dialog";
import { PhaseRow, PlanRow } from "./phase-row";
import { usePhasePlan } from "./use-phase-plan";

type Props = { workspaceSlug: string; projectId: string };

/** Which rows are open, so that they still are when coming back from a work item */
const openRows = new Map<string, Set<string>>();

/** The project as a waterfall: its phases one below the other, each with its work items, period and progress. */
export const PhasePlanRoot = observer(function PhasePlanRoot({ workspaceSlug, projectId }: Props) {
  const { t } = useTranslation();
  const pathname = usePathname();
  // states
  const [expanded, setExpanded] = useState<Set<string>>(() => openRows.get(pathname) ?? new Set());
  const [selectedMilestone, setSelectedMilestone] = useState<string>();
  const [planning, setPlanning] = useState<string>();
  const [newIssue, setNewIssue] = useState<Partial<TIssue>>();
  const [isAgreeing, setIsAgreeing] = useState(false);
  // store hooks
  const { phases, getPhaseById } = usePhase();
  const { getStateById } = useProjectState();
  const { issues, issuesFilter } = useIssues(EIssuesStoreType.PROJECT);
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { allowPermissions } = useUserPermissions();
  const { initGantt, setRows } = useTimeLineChart(GANTT_TIMELINE_TYPE.PLAN) as IPlanTimeLineStore;
  // data
  const { data: issueIds, error } = useAllIssues(workspaceSlug, projectId);
  const { plans, isLoaded, save } = usePhasePlan(workspaceSlug, projectId);
  const { data: milestones } = useMilestones(workspaceSlug, projectId);
  const { isShown } = useShownMilestones(workspaceSlug);
  const { days } = useWorkCalendar();
  useSWR(
    `PROJECT_ISSUES_${workspaceSlug}_${projectId}`,
    async () => {
      await issuesFilter?.fetchFilters(workspaceSlug, projectId);
    },
    { revalidateIfStale: false, revalidateOnFocus: false }
  );

  useEffect(() => {
    openRows.set(pathname, expanded);
  }, [pathname, expanded]);
  useEffect(() => {
    initGantt();
  }, [initGantt]);

  // derived values
  const isEditable = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    projectId
  );
  const today = toLocalISODate(new Date());
  const planIssues = (issueIds ?? []).flatMap((id): TPlanIssue[] => {
    const issue = getIssueById(id);
    if (!issue || issue.archived_at) return [];
    const state = getStateById(issue.state_id);
    return [{ ...issue, progress: getShownProgress(issue, state), group: state?.group }];
  });
  const { rows, hidden } = getPlanRows(phases, plans, planIssues, expanded);
  const rowKey = rows.map(({ id }) => id).join(",");
  const rowIds = useMemo(() => (rowKey ? rowKey.split(",") : []), [rowKey]);
  const phaseOf = new Map(planIssues.map(({ id, phase_id }) => [id, getPhaseById(phase_id)?.id ?? null]));
  const summaries: Record<string, TPhaseSummary> = {};
  const issuesOf: Record<string, Set<string>> = {};
  for (const { id } of rows.filter((row) => isPhaseRow(row.id))) {
    const own = planIssues.filter((issue) => getPhaseRowId(phaseOf.get(issue.id)) === id);
    summaries[id] = getPhaseSummary(own, plans[getPhaseIdOfRow(id) ?? ""], today, days.daysOff);
    issuesOf[id] = new Set(own.map((issue) => issue.id));
  }
  const bars = Object.entries(summaries).map(([id, { start_date, end_date }]) => ({
    id,
    name: getPhaseById(getPhaseIdOfRow(id))?.name ?? "",
    start_date,
    target_date: end_date,
  }));

  // The timeline only needs to know when a row or a date has changed, not on every render
  const chartKey = JSON.stringify([rowIds, bars]);
  useEffect(() => {
    const [ids, phaseBars] = JSON.parse(chartKey);
    setRows(ids, phaseBars);
  }, [chartKey, setRows]);

  const toggle = useCallback(
    (id: string) =>
      setExpanded((previous) => {
        const next = new Set(previous);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    []
  );
  const parentsKey = planIssues
    .filter(({ parent_id, id }) => parent_id && phaseOf.get(parent_id) === phaseOf.get(id))
    .map(({ parent_id }) => parent_id)
    .join(",");
  const depthsKey = JSON.stringify(rows.map(({ id, depth }) => [id, depth]));
  const hierarchy = useMemo(() => {
    const parents = new Set(parentsKey.split(","));
    const depths: Record<string, number> = Object.fromEntries(JSON.parse(depthsKey));
    return { expanded, depths, toggle, hasChildren: (id: string) => parents.has(id), isByPhase: true };
  }, [expanded, depthsKey, parentsKey, toggle]);

  const allOpen = [...Object.keys(summaries).filter((id) => issuesOf[id].size > 0), ...parentsKey.split(",")];
  const isAllOpen = allOpen.every((id) => !id || expanded.has(id));

  // handlers
  const reportError = (failure: unknown) =>
    setToast({
      type: "error",
      title: t("error"),
      message: getResourceConflict(failure)
        ? t("planning.conflict")
        : localText("The change could not be saved. Please reload the page and try again."),
    });
  const moveToPhase = async (issueId: string, phaseId: string | null) => {
    const moved = getMovedAlong(issueId, planIssues);
    const before = getIssueById(issueId)?.phase_id ?? null;
    const assign = async (target: string | null) => {
      for (const id of moved)
        // oxlint-disable-next-line no-await-in-loop -- a parent first, what belongs to it takes over its phase
        await issues.updateIssue(workspaceSlug, projectId, id, { phase_id: target });
    };
    try {
      await assign(phaseId);
      setToast({
        type: "success",
        title: localText("“{name}” is now in “{phase}”", {
          name: getIssueById(issueId)?.name ?? "",
          phase: getPhaseById(phaseId)?.name ?? localText("No phase"),
        }),
        actionItems: [{ label: localText("Undo"), onClick: () => void assign(before).catch(reportError) }],
        timeout: UNDO_TIMEOUT,
      });
    } catch (failure) {
      reportError(failure);
    }
  };
  const updateBlock = async (issue: TIssue, data: IBlockUpdateData) => {
    try {
      const { sort_order: _sortOrder, ...dates } = data;
      await issues.updateIssue(workspaceSlug, projectId, issue.id, dates as Partial<TIssue>);
    } catch (failure) {
      reportError(failure);
    }
  };
  const updateBlockDates = async (updates: IBlockUpdateDependencyData[]) => {
    await issues.updateIssueDates(workspaceSlug, updates, projectId).catch(reportError);
  };
  const agree = async () => {
    const changes = Object.entries(summaries).flatMap(([id, { start_date, end_date }]) => {
      const phase_id = getPhaseIdOfRow(id);
      return phase_id && start_date && end_date ? [{ phase_id, start_date, end_date }] : [];
    });
    if (await save(changes)) setIsAgreeing(false);
  };
  /** Work items hang below their phase, so a line to a closed phase ends at its bar */
  const getIssueOrPhase = (id: string) => {
    if (isPhaseRow(id) || !phaseOf.has(id)) return undefined;
    const parentId = getIssueById(id)?.parent_id;
    const isBelow = !!parentId && phaseOf.has(parentId) && phaseOf.get(parentId) === phaseOf.get(id);
    return { parent_id: isBelow ? parentId : getPhaseRowId(phaseOf.get(id)) };
  };
  const isMovable = (id: string) => isEditable && !isPhaseRow(id);

  const hasAgreedDates = Object.values(plans).some((plan) => plan.start_date || plan.end_date);
  const planned = planning ? getPhaseById(planning) : undefined;
  const isReady = !!issueIds && isLoaded;

  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROJECT}>
      <AppHeader
        header={
          <PhasePlanHeader
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            milestoneId={selectedMilestone}
            onMilestone={setSelectedMilestone}
            isEditable={isEditable}
            isAllOpen={isAllOpen}
            onToggleAll={() => setExpanded(new Set(isAllOpen ? [] : allOpen))}
            onAgree={() => setIsAgreeing(true)}
            onAdd={() => setNewIssue({ project_id: projectId })}
          />
        }
      />
      <ProjectHead />
      <ContentWrapper>
        {error ? (
          <p role="alert" className="p-5 text-13 text-danger-primary">
            {t("planning.error")}
          </p>
        ) : !isReady ? (
          <p role="status" className="p-5 text-13 text-secondary">
            {t("loading")}
          </p>
        ) : phases.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-5 text-center text-13 text-secondary">
            <p>{localText("The plan shows a project by its phases. There are none yet.")}</p>
            {allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE, workspaceSlug) && (
              <Link className="text-accent-primary hover:underline" to={`/${workspaceSlug}/settings/phases/`}>
                {localText("Set up phases")}
              </Link>
            )}
          </div>
        ) : (
          <IssueTimelineHierarchyContext.Provider value={hierarchy}>
            <TimeLineTypeContext.Provider value={GANTT_TIMELINE_TYPE.PLAN}>
              <GanttChartRoot
                border={false}
                title={localText("Phases and tasks")}
                loaderTitle={t("issue.label", { count: planIssues.length })}
                itemCount={planIssues.length}
                blockIds={rowIds}
                dependencyOverlay={
                  <>
                    <AgreedPeriods rowIds={rowIds} plans={plans} summaries={summaries} />
                    <TimelineDependencies
                      workspace={workspaceSlug}
                      projectIds={[projectId]}
                      rowIds={rowIds}
                      getIssue={getIssueOrPhase}
                    />
                  </>
                }
                deadlineOverlay={
                  milestones && <TimelineDeadlines milestones={milestones} onOpen={setSelectedMilestone} />
                }
                headerControl={<MilestoneKindFilter workspaceSlug={workspaceSlug} />}
                extraRows={getMilestoneRows(milestones?.filter(isShown), setSelectedMilestone)}
                blockUpdateHandler={(issue, data) => void updateBlock(issue, data)}
                blockToRender={(data: { id: string }) =>
                  isPhaseRow(data.id) ? (
                    <PhaseBar phase={getPhaseById(getPhaseIdOfRow(data.id)) ?? null} summary={summaries[data.id]} />
                  ) : (
                    <IssueGanttBlock
                      issueId={data.id}
                      color={getPhaseById(phaseOf.get(data.id))?.color ?? NO_PHASE_COLOR}
                    />
                  )
                }
                sidebarToRender={() => (
                  <>
                    {rows.map(({ id, phase }) => {
                      const phaseId = isPhaseRow(id) ? getPhaseIdOfRow(id) : (phaseOf.get(id) ?? null);
                      return (
                        <PlanRow
                          key={id}
                          rowId={id}
                          phaseId={phaseId}
                          issueId={isPhaseRow(id) ? undefined : id}
                          isDropAllowed={isEditable}
                          onMove={(issueId, target) => void moveToPhase(issueId, target)}
                        >
                          {isPhaseRow(id) ? (
                            <PhaseRow
                              rowId={id}
                              projectId={projectId}
                              phase={phase ?? null}
                              summary={summaries[id]}
                              issueIds={issuesOf[id]}
                              ownerId={plans[phaseId ?? ""]?.owner_id}
                              isOpen={expanded.has(id)}
                              isEditable={isEditable}
                              onToggle={() => toggle(id)}
                              onAdd={() => setNewIssue({ project_id: projectId, phase_id: phaseId })}
                              onPlan={() => setPlanning(phaseId ?? undefined)}
                              onHide={() => void save([{ phase_id: phaseId!, is_needed: false }])}
                            />
                          ) : (
                            <PlanIssueRow id={id} />
                          )}
                        </PlanRow>
                      );
                    })}
                  </>
                )}
                quickAdd={
                  hidden.length > 0 && (
                    <HiddenPhases
                      phases={hidden}
                      isEditable={isEditable}
                      onShow={(id) => void save([{ phase_id: id, is_needed: true }])}
                    />
                  )
                }
                enableBlockLeftResize={isMovable}
                enableBlockRightResize={isMovable}
                enableBlockMove={isMovable}
                enableAddBlock={isMovable}
                updateBlockDates={updateBlockDates}
                showAllBlocks
                defaultView="quarter"
                enableDependency
              />
            </TimeLineTypeContext.Provider>
          </IssueTimelineHierarchyContext.Provider>
        )}
      </ContentWrapper>
      {planned && (
        <PhasePlanDialog
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          phase={planned}
          plan={plans[planned.id]}
          summary={summaries[getPhaseRowId(planned.id)]}
          onSave={save}
          onClose={() => setPlanning(undefined)}
        />
      )}
      <CreateUpdateIssueModal
        isOpen={!!newIssue}
        onClose={() => setNewIssue(undefined)}
        data={newIssue}
        storeType={EIssuesStoreType.PROJECT}
      />
      <ConfirmDialog
        isOpen={isAgreeing}
        handleClose={() => setIsAgreeing(false)}
        handleSubmit={agree}
        isSubmitting={false}
        variant="primary"
        title={localText("Record the dates of today as agreed?")}
        content={
          hasAgreedDates
            ? localText("The dates of the tasks become the agreed period of each phase. This replaces the ones so far.")
            : localText(
                "The dates of the tasks become the agreed period of each phase. Later changes are measured by it."
              )
        }
        primaryButtonText={{ default: localText("Record") }}
      />
      <IssuePeekOverview />
    </IssuesStoreContext.Provider>
  );
});

const PlanIssueRow = observer(function PlanIssueRow({ id }: { id: string }) {
  const { getBlockById } = useTimeLineChart(GANTT_TIMELINE_TYPE.PLAN);
  const block = getBlockById(id);
  if (!block) return <div style={{ height: BLOCK_HEIGHT }} />;
  return <IssuesSidebarBlock block={block} enableSelection={false} isDragging={false} />;
});
