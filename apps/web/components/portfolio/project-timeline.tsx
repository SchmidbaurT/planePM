/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext, useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react";
import { Link } from "react-router";
import { ChevronDown, ChevronRight } from "lucide-react";
import { localText, useTranslation } from "@plane/i18n";
import { GANTT_TIMELINE_TYPE } from "@plane/types";
import type {
  TPortfolioDetail,
  TPortfolioMilestone,
  TPortfolioPhase,
  TPortfolioProject,
  TPortfolioTimelineRow,
} from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { GanttChartRoot } from "@/components/gantt-chart";
import { BLOCK_HEIGHT } from "@/components/gantt-chart/constants";
import { TimeLineTypeContext } from "@/components/gantt-chart/contexts";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import { TimelineDependencies } from "@/components/gantt-chart/dependencies";
import { getPeriodLabel, getSummary, StateDiamond } from "@/components/milestones/axis";
import { MilestoneKindFilter, useShownMilestones } from "@/components/milestones/kind-filter";
import { NO_PHASE_COLOR } from "@/components/phase-plan/phase-bar";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { MilestoneManager } from "@/components/project/milestones";
import { formatProgressOrDash } from "@/helpers/issue-progress";
import { getHierarchyRows } from "@/helpers/planning";
import { getPhaseSegments } from "@/helpers/portfolio";
import { getDaysBetween } from "@/helpers/timeline-dependencies";
import { usePhase } from "@/hooks/store/use-phase";
import { useTimeLineChartStore } from "@/hooks/use-timeline-chart";
import { StoreContext } from "@/lib/store-context";
import { planningService } from "@/services/planning.service";
import { HealthIcon, ProjectSummary } from "./project-summary";

type TRow = TPortfolioTimelineRow & {
  depth: number;
  kind: "project" | "milestone" | "phase" | "issue" | "more";
  source: TPortfolioProject;
  milestone?: TPortfolioMilestone;
  phase?: TPortfolioPhase;
};

const getPhaseRow = (projectId: string, phaseId: string | null) => `phase:${projectId}:${phaseId ?? "none"}`;

/** All projects below each other. Opened, one shows its milestones and its phases, and these their tasks. */
export const ProjectTimeline = observer(function ProjectTimeline({
  projects,
  select,
  zoom,
  workspace,
}: {
  projects: TPortfolioProject[];
  select: (project: TPortfolioProject) => void;
  zoom: "week" | "month" | "quarter";
  workspace: string;
}) {
  const { t, currentLocale } = useTranslation();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [details, setDetails] = useState<Record<string, TPortfolioDetail>>({});
  const [loading, setLoading] = useState<Set<string>>(new Set());
  const [failedProjects, setFailedProjects] = useState<Set<string>>(new Set());
  const [error, setError] = useState(false);
  const [milestoneSelection, setMilestoneSelection] = useState<{ project: string; id: string }>();
  const { getPhaseById } = usePhase();
  const { kinds } = useShownMilestones(workspace);
  const kindKey = kinds.join(",");
  const context = useContext(StoreContext);
  const store = context?.timelineStore.projectTimeLineStore;
  const issueMap = Object.fromEntries(
    Object.values(details)
      .flatMap((detail) => detail.results)
      .map((issue) => [issue.id, issue])
  );
  const rows = useMemo(() => {
    const result: TRow[] = [];
    for (const project of projects) {
      result.push({ ...project, depth: 0, kind: "project", source: project });
      if (!expanded.has(project.id)) continue;
      const shared = { project_id: project.id, source: project };
      for (const milestone of project.milestones.filter(({ kind }) => kindKey.split(",").includes(kind)))
        result.push({
          ...shared,
          id: milestone.id,
          name: milestone.name,
          start_date: null,
          target_date: null,
          depth: 1,
          kind: "milestone",
          milestone,
        });
      const issues = details[project.id]?.results ?? [];
      const pushIssues = (own: typeof issues, depth: number) => {
        const map = Object.fromEntries(own.map((issue) => [issue.id, issue]));
        for (const row of getHierarchyRows(Object.keys(map), map, expanded))
          result.push({ ...map[row.id], ...shared, depth: row.depth + depth, kind: "issue" });
      };
      for (const phase of project.phases) {
        const id = getPhaseRow(project.id, phase.phase_id);
        result.push({
          ...shared,
          id,
          name: "",
          start_date: phase.start_date,
          target_date: phase.end_date,
          progress: phase.progress,
          depth: 1,
          kind: "phase",
          phase,
        });
        if (!expanded.has(id)) continue;
        const own = issues.filter((issue) => issue.phase_id === phase.phase_id);
        const top = own.filter(({ parent_id }) => !own.some((issue) => issue.id === parent_id));
        // A single parent named like the phase would only be the same row once more
        const isSame = top.length === 1 && own.length > 1 && top[0].name === getPhaseById(phase.phase_id)?.name;
        pushIssues(isSame ? own.filter((issue) => issue !== top[0]) : own, 2);
      }
      const known = new Set(project.phases.map(({ phase_id }) => phase_id));
      pushIssues(
        issues.filter((issue) => !issue.phase_id || !known.has(issue.phase_id)),
        1
      );
      if (details[project.id]?.next_cursor || loading.has(project.id) || failedProjects.has(project.id))
        result.push({
          ...shared,
          id: `more:${project.id}`,
          name: t(loading.has(project.id) ? "loading" : "load_more"),
          start_date: null,
          target_date: null,
          depth: 1,
          kind: "more",
        });
    }
    return result;
  }, [projects, details, expanded, loading, failedProjects, kindKey, getPhaseById, t]);
  const load = async (projectId: string, cursor = "0") => {
    setLoading((previous) => new Set([...previous, projectId]));
    setError(false);
    setFailedProjects((previous) => new Set([...previous].filter((id) => id !== projectId)));
    try {
      const page = await planningService.detail(workspace, projectId, cursor);
      setDetails((previous) => ({
        ...previous,
        [projectId]: {
          ...page,
          results: cursor === "0" ? page.results : [...(previous[projectId]?.results ?? []), ...page.results],
        },
      }));
    } catch {
      setError(true);
      setFailedProjects((previous) => new Set([...previous, projectId]));
    } finally {
      setLoading((previous) => new Set([...previous].filter((id) => id !== projectId)));
    }
  };
  const toggle = (id: string, projectRow = false) => {
    setExpanded(
      (previous) => new Set(previous.has(id) ? [...previous].filter((value) => value !== id) : [...previous, id])
    );
    if (projectRow && !expanded.has(id) && !details[id]) void load(id);
  };
  useEffect(() => {
    store?.setProjects(rows);
  }, [rows, store]);
  useEffect(
    () => () => {
      store?.setProjects([]);
    },
    [store]
  );
  const getName = (row: TRow) =>
    row.phase ? (getPhaseById(row.phase.phase_id)?.name ?? localText("No phase")) : row.name;
  const canOpen = (row: TRow) =>
    row.kind === "project" ||
    row.kind === "phase" ||
    (row.kind === "issue" && !!details[row.source.id]?.results.some((issue) => issue.parent_id === row.id));

  const renderRowContent = (row: TRow) => {
    if (row.kind === "project") return <ProjectSummary project={row.source} onSelect={() => select(row.source)} />;
    if (row.kind === "issue")
      return (
        <Link className="min-w-0 flex-1 truncate" to={`/${workspace}/projects/${row.source.id}/issues/${row.id}/`}>
          {row.name}
        </Link>
      );
    if (row.milestone) {
      const { milestone } = row;
      return (
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          title={getSummary(milestone)}
          onClick={() => setMilestoneSelection({ project: row.source.id, id: milestone.id })}
        >
          <MilestoneKindIcon kind={milestone.kind} className="text-tertiary" />
          <span className="min-w-0 flex-1 truncate">{milestone.name}</span>
          <span className="shrink-0 text-11 text-tertiary">{getPeriodLabel(milestone)}</span>
        </button>
      );
    }
    const phase = getPhaseById(row.phase?.phase_id);
    if (row.phase)
      return (
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {phase && <PhaseBadge phase={phase} />}
          <span className="truncate">{getName(row)}</span>
        </span>
      );
    return (
      <button
        type="button"
        className="min-w-0 flex-1 truncate text-left"
        disabled={loading.has(row.source.id)}
        onClick={() => void load(row.source.id, details[row.source.id]?.next_cursor ?? "0")}
      >
        {row.name}
      </button>
    );
  };

  return (
    <TimeLineTypeContext.Provider value={GANTT_TIMELINE_TYPE.PROJECT}>
      {error && (
        <p role="alert" className="text-13 text-danger-primary">
          {t("planning.error")}
        </p>
      )}
      <GanttChartRoot
        initialView={zoom}
        title={t("sidebar.projects")}
        loaderTitle={t("sidebar.projects")}
        itemCount={projects.length}
        blockIds={rows.map((row) => row.id)}
        headerControl={<MilestoneKindFilter workspaceSlug={workspace} />}
        dependencyOverlay={
          <>
            <TimelineDependencies
              workspace={workspace}
              projectIds={projects.map((project) => project.id)}
              rowIds={rows.map((row) => row.id)}
              getIssue={(id) => issueMap[id]}
            />
            <MilestonesInRows
              rows={rows}
              kinds={kinds}
              onOpen={(milestone) => setMilestoneSelection({ project: milestone.project_id, id: milestone.id })}
            />
          </>
        }
        blockUpdateHandler={() => undefined}
        showAllBlocks
        sidebarToRender={() => (
          <div>
            {rows.map((row) => (
              <div
                key={row.id}
                className="flex w-full items-center justify-between gap-2 border-b border-subtle px-3 text-left text-13 hover:bg-layer-1"
                style={{ height: BLOCK_HEIGHT, paddingLeft: 8 + row.depth * 16 }}
              >
                {canOpen(row) ? (
                  <button
                    type="button"
                    className="flex size-6 shrink-0 items-center justify-center"
                    aria-expanded={expanded.has(row.id)}
                    aria-label={`${t("common.sub_work_items")}: ${getName(row)}`}
                    title={t("common.sub_work_items")}
                    disabled={loading.has(row.id)}
                    onClick={() => toggle(row.id, row.kind === "project")}
                  >
                    {expanded.has(row.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                ) : (
                  <span className="size-6 shrink-0" />
                )}
                {renderRowContent(row)}
                {(row.kind === "project" || row.kind === "phase") && (
                  <span className="w-9 shrink-0 text-right text-11 text-tertiary tabular-nums">
                    {formatProgressOrDash(row.progress ?? null, currentLocale)}
                  </span>
                )}
                {row.kind === "project" && <HealthIcon health={row.source.health} />}
              </div>
            ))}
          </div>
        )}
        blockToRender={(block: TPortfolioTimelineRow) => {
          const row = rows.find(({ id }) => id === block.id);
          if (row?.kind === "project") return <ProjectBar project={row.source} onSelect={() => select(row.source)} />;
          const color = row?.phase && (getPhaseById(row.phase.phase_id)?.color ?? NO_PHASE_COLOR);
          const title = [
            `${row ? getName(row) : block.name}: ${renderFormattedDate(block.start_date)} - ${renderFormattedDate(block.target_date)}`,
            ...(row?.phase ? [`${row.phase.progress ?? 0} %`] : []),
          ].join(" · ");
          if (color)
            return (
              <div
                className="relative h-4 w-full overflow-hidden rounded-xs"
                style={{ boxShadow: `inset 0 0 0 1px ${color}` }}
                title={title}
              >
                <span className="absolute inset-0 opacity-30" style={{ backgroundColor: color }} />
                <span
                  className="absolute inset-y-0 left-0"
                  style={{ backgroundColor: color, width: `${row.phase?.progress ?? 0}%` }}
                />
              </div>
            );
          return (
            <Link
              className={`relative flex h-full w-full min-w-0 items-center overflow-hidden rounded border px-2 text-left text-12 ${block.is_blocked ? "border-danger-strong bg-danger-subtle text-danger-primary" : "border-accent-primary bg-accent-primary/10 text-primary"}`}
              title={title}
              to={`/${workspace}/projects/${block.project_id}/issues/${block.id}/`}
            >
              <span className="relative truncate">{block.name}</span>
            </Link>
          );
        }}
      />
      {milestoneSelection && (
        <div className="hidden">
          <MilestoneManager
            workspace={workspace}
            project={milestoneSelection.project}
            selectedId={milestoneSelection.id}
            onCloseSelection={() => setMilestoneSelection(undefined)}
          />
        </div>
      )}
    </TimeLineTypeContext.Provider>
  );
});

/** The bar of a project in the colours of its phases, each filled as far as the work has come */
const ProjectBar = observer(function ProjectBar({
  project,
  onSelect,
}: {
  project: TPortfolioProject;
  onSelect: () => void;
}) {
  const { getPhaseById } = usePhase();
  const { start_date, target_date, name } = project;
  if (!start_date || !target_date) return null;
  const days = getDaysBetween(start_date, target_date) + 1;
  const segments = getPhaseSegments(project.phases);
  const title = [
    `${name}: ${renderFormattedDate(start_date)} – ${renderFormattedDate(target_date)}`,
    ...project.phases.map(
      (phase) =>
        `${getPhaseById(phase.phase_id)?.name}: ${[phase.start_date, phase.end_date]
          .filter(Boolean)
          .map((date) => renderFormattedDate(date!))
          .join(" – ")} · ${phase.progress ?? 0} %`
    ),
  ].join("\n");
  return (
    <button
      type="button"
      className="relative h-5 w-full overflow-hidden rounded-xs border border-strong bg-layer-1"
      title={title}
      aria-label={title}
      onClick={onSelect}
    >
      {segments.map((segment) => {
        const color = getPhaseById(segment.phase_id)?.color ?? NO_PHASE_COLOR;
        return (
          <span
            key={segment.start}
            className="absolute inset-y-0"
            style={{
              left: `${(getDaysBetween(start_date, segment.start) / days) * 100}%`,
              width: `${((getDaysBetween(segment.start, segment.end) + 1) / days) * 100}%`,
            }}
          >
            <span className="absolute inset-0 opacity-30" style={{ backgroundColor: color }} />
            <span className="absolute inset-y-0 left-0" style={{ backgroundColor: color, width: `${segment.done}%` }} />
          </span>
        );
      })}
    </button>
  );
});

/** Every milestone in the row of its project, and in a row of its own below an opened one */
const MilestonesInRows = observer(function MilestonesInRows({
  rows,
  kinds,
  onOpen,
}: {
  rows: TRow[];
  kinds: string[];
  onOpen: (milestone: TPortfolioMilestone) => void;
}) {
  const { getPositionFromDateOnGantt, currentViewData } = useTimeLineChartStore();
  const middle = (currentViewData?.data.dayWidth ?? 0) / 2;
  return rows.flatMap((row, index) => {
    const milestones =
      row.kind === "project"
        ? row.source.milestones.filter(({ kind }) => kinds.includes(kind))
        : row.milestone
          ? [row.milestone]
          : [];
    return milestones.map((milestone) => {
      const left = getPositionFromDateOnGantt(`${milestone.target_date}T00:00:00`, middle);
      if (left === undefined) return null;
      return (
        <button
          key={`${row.id}:${milestone.id}`}
          type="button"
          // In front of the bars, and large enough to be hit
          className="pointer-events-auto absolute z-[6] grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center"
          style={{ left, top: index * BLOCK_HEIGHT + BLOCK_HEIGHT / 2 }}
          title={getSummary(milestone)}
          aria-label={getSummary(milestone)}
          onClick={() => onOpen(milestone)}
        >
          <StateDiamond state={milestone.state} className="shadow-raised-100" />
        </button>
      );
    });
  });
});
