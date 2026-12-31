/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { observer } from "mobx-react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { localText, useTranslation } from "@plane/i18n";
import { GANTT_TIMELINE_TYPE } from "@plane/types";
import type { TIssue } from "@plane/types";
import { cn } from "@plane/utils";
import { BLOCK_HEIGHT } from "@/components/gantt-chart/constants";
import { TimeLineTypeContext } from "@/components/gantt-chart/contexts";
import { TimelineDependencies } from "@/components/gantt-chart/dependencies";
import { GanttChartRoot } from "@/components/gantt-chart/root";
import { IssuesSidebarBlock } from "@/components/gantt-chart/sidebar/issues/block";
import { IssueGanttBlock, IssueTimelineHierarchyContext } from "@/components/issues/issue-layouts/gantt/blocks";
import type { TIssueGroup } from "@/helpers/phase-view";
import { useTimeLineChart, useTimeLineChartStore } from "@/hooks/use-timeline-chart";
import type { IPlanTimeLineStore } from "@/store/timeline/plan-timeline.store";
import type { TIssueActions } from "@/hooks/use-overview-issue-actions";

type Props = {
  workspaceSlug: string;
  color: string;
  groups: TIssueGroup<TIssue>[];
  renderTitle: (key: string) => React.ReactNode;
  hasGroups: boolean;
  actions: TIssueActions;
};

const getGroupRowId = (key: string) => `group:${key}`;
const isGroupRow = (id: string) => id.startsWith("group:");

/** The same groups as in the list, with a bar over each from its first to its last day. */
export const PhaseViewTimeline = observer(function PhaseViewTimeline(props: Props) {
  const { workspaceSlug, color, groups, renderTitle, hasGroups, actions } = props;
  const { t } = useTranslation();
  const { initGantt, setRows } = useTimeLineChart(GANTT_TIMELINE_TYPE.PLAN) as IPlanTimeLineStore;
  const [closed, setClosed] = useState<Set<string>>(new Set());
  // Before the chart below sets itself up, which it does in an ordinary effect
  useLayoutEffect(() => {
    initGantt();
  }, [initGantt]);

  // A shared work item is in the groups of several persons, but the timeline can only draw it once
  const seen = new Set<string>();
  const rows = groups.flatMap(({ key, issues }) => {
    const own = issues.filter(({ id }) => !seen.has(id) && seen.add(id));
    const isOpen = !closed.has(key);
    return [
      ...(hasGroups ? [{ id: getGroupRowId(key), key, isOpen, count: own.length }] : []),
      ...(isOpen || !hasGroups ? own.map(({ id }) => ({ id, key, isOpen: false, count: 0 })) : []),
    ];
  });
  const rowKey = rows.map(({ id }) => id).join(",");
  const rowIds = useMemo(() => (rowKey ? rowKey.split(",") : []), [rowKey]);
  const bars = hasGroups
    ? groups.map(({ key, issues }) => {
        const dates = issues.flatMap(({ start_date, target_date }) => [start_date, target_date]);
        const days = dates.filter((date): date is string => !!date);
        return {
          id: getGroupRowId(key),
          name: "",
          start_date: days.reduce<string | null>((first, day) => (!first || day < first ? day : first), null),
          target_date: days.reduce<string | null>((last, day) => (!last || day > last ? day : last), null),
        };
      })
    : [];
  const chartKey = JSON.stringify([rowIds, bars]);
  useEffect(() => {
    const [ids, groupBars] = JSON.parse(chartKey);
    setRows(ids, groupBars);
  }, [chartKey, setRows]);

  const hierarchy = useMemo(
    () => ({
      expanded: new Set<string>(),
      depths: {} as Record<string, number>,
      toggle: () => undefined,
      hasChildren: () => false,
      isByPhase: true,
    }),
    []
  );
  const toggle = (key: string) =>
    setClosed((previous) => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const count = seen.size;
  const isMovable = (id: string) => !isGroupRow(id) && actions.isEditable(id);
  const projectIds = [...new Set(groups.flatMap(({ issues }) => issues.map(({ project_id }) => project_id)))].filter(
    (id): id is string => !!id
  );
  const groupOf = new Map(rows.filter(({ id }) => !isGroupRow(id)).map(({ id, key }) => [id, key]));

  return (
    <IssueTimelineHierarchyContext.Provider value={hierarchy}>
      <TimeLineTypeContext.Provider value={GANTT_TIMELINE_TYPE.PLAN}>
        <GanttChartRoot
          border={false}
          title={t("work_items")}
          loaderTitle={t("issue.label", { count })}
          itemCount={count}
          blockIds={rowIds}
          dependencyOverlay={
            <TimelineDependencies
              workspace={workspaceSlug}
              projectIds={projectIds}
              rowIds={rowIds}
              // Only between work items of this phase, the rest is not on the page
              getIssue={(id) => (groupOf.has(id) ? { parent_id: null } : undefined)}
            />
          }
          blockUpdateHandler={(issue, { sort_order: _sortOrder, ...dates }) =>
            void actions.update(issue.id, dates as Partial<TIssue>)
          }
          updateBlockDates={async (updates) => actions.updateDates(updates)}
          blockToRender={({ id }: { id: string }) =>
            isGroupRow(id) ? (
              <div className="flex h-full w-full items-center">
                <div className="h-2.5 w-full rounded-xs opacity-40" style={{ backgroundColor: color }} />
              </div>
            ) : (
              <IssueGanttBlock issueId={id} color={color} />
            )
          }
          sidebarToRender={() =>
            rows.map((row) =>
              isGroupRow(row.id) ? (
                <GroupRow
                  key={row.id}
                  id={row.id}
                  isOpen={row.isOpen}
                  count={row.count}
                  onToggle={() => toggle(row.key)}
                >
                  {renderTitle(row.key)}
                </GroupRow>
              ) : (
                <WorkItemRow key={row.id} id={row.id} />
              )
            )
          }
          enableBlockLeftResize={isMovable}
          enableBlockRightResize={isMovable}
          enableBlockMove={isMovable}
          enableAddBlock={isMovable}
          showAllBlocks
          defaultView="month"
          enableDependency
        />
      </TimeLineTypeContext.Provider>
    </IssueTimelineHierarchyContext.Provider>
  );
});

type GroupRowProps = { id: string; isOpen: boolean; count: number; onToggle: () => void; children: React.ReactNode };

const GroupRow = observer(function GroupRow({ id, isOpen, count, onToggle, children }: GroupRowProps) {
  const { updateActiveBlockId, isBlockActive } = useTimeLineChartStore();
  return (
    <button
      type="button"
      className={cn(
        "flex w-full items-center gap-1.5 border-t border-subtle bg-layer-1/60 pr-4 pl-2 text-left text-13",
        {
          "bg-layer-1": isBlockActive(id),
        }
      )}
      style={{ height: BLOCK_HEIGHT }}
      aria-expanded={isOpen}
      onClick={onToggle}
      onMouseEnter={() => updateActiveBlockId(id)}
      onMouseLeave={() => updateActiveBlockId(null)}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <span className="text-12 text-tertiary" title={localText("Tasks")}>
        {count}
      </span>
    </button>
  );
});

const WorkItemRow = observer(function WorkItemRow({ id }: { id: string }) {
  const { getBlockById } = useTimeLineChart(GANTT_TIMELINE_TYPE.PLAN);
  const block = getBlockById(id);
  if (!block) return <div style={{ height: BLOCK_HEIGHT }} />;
  return <IssuesSidebarBlock block={block} enableSelection={false} isDragging={false} />;
});
