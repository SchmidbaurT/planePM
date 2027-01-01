/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext, useId, useState } from "react";
import { observer } from "mobx-react";
import { createPortal } from "react-dom";
import { sortBy } from "lodash-es";
import { TriangleAlert } from "lucide-react";
import { localText, useTranslation } from "@plane/i18n";
import type { TTimelineRelation } from "@plane/types";
import {
  describeRelationConflict,
  getDaysBetween,
  getDependencyPath,
  getRelationGroup,
  isOrderRelation,
} from "@/helpers/timeline-dependencies";
import { describeBuffer } from "@/helpers/deadline";
import type { TBarPosition, TRelationGroup } from "@/helpers/timeline-dependencies";
import { useProjectRelations } from "@/hooks/use-project-relations";
import { useTimeLineChartStore } from "@/hooks/use-timeline-chart";
import { BLOCK_HEIGHT } from "./constants";
import { TimelineDependencyViewContext } from "./contexts";
import { DependencyPanel } from "./dependency-panel";

const BAR_HEIGHT = 32;

/** From the back to the front, so that a conflict is never hidden by a line that is all right. */
const LAYERS: TRelationGroup[] = ["done", "planned", "blocked", "conflict"];

const STYLES: Record<TRelationGroup, { color: string; width: number; opacity: number; dash?: string }> = {
  done: { color: "text-tertiary", width: 1, opacity: 0.25 },
  planned: { color: "text-tertiary", width: 1, opacity: 0.6 },
  blocked: { color: "text-warning-primary", width: 1.5, opacity: 1, dash: "4 3" },
  conflict: { color: "text-danger-primary", width: 1.5, opacity: 1 },
};

/** An arrow head cannot take over the colour of its line in every browser, so there is one per colour. */
const ARROWS = {
  calm: "text-tertiary",
  highlighted: "text-accent-primary",
  blocked: "text-warning-primary",
  conflict: "text-danger-primary",
};

type TLine = { edge: TTimelineRelation; ids: string[]; group: TRelationGroup; path: string; rows: [string, string] };

type Props = {
  workspace: string;
  projectIds: string[];
  rowIds: string[];
  getIssue: (id: string) => { parent_id?: string | null } | undefined;
};

/** The dependencies between the bars. Quiet as long as all is well, red where dates do not fit together. */
export const TimelineDependencies = observer(function TimelineDependencies(props: Props) {
  const { workspace, projectIds, rowIds, getIssue } = props;
  const { t } = useTranslation();
  const markerId = useId().replaceAll(":", "");
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const { mode } = useContext(TimelineDependencyViewContext);
  const { getBlockById, getPositionFromDateOnGantt, activeBlockId, currentViewData } = useTimeLineChartStore();
  const { data, error } = useProjectRelations(workspace, projectIds);

  const relations = (data ?? []).filter(isOrderRelation);
  const rowIndex = new Map(rowIds.map((id, index) => [id, index]));
  const dayWidth = currentViewData?.data.dayWidth ?? 0;

  /** The row of the work item, or the one of the closest parent (or project) that is shown instead */
  const getRowId = (id: string, projectId: string) => {
    const visited = new Set<string>();
    for (let current: string | null | undefined = id; current && !visited.has(current); ) {
      if (rowIndex.has(current)) return current;
      visited.add(current);
      current = getIssue(current)?.parent_id;
    }
    return rowIndex.has(projectId) ? projectId : undefined;
  };

  const getPosition = (id: string, rowId: string, date: string | null): TBarPosition | undefined => {
    const row = rowIndex.get(rowId)!;
    const block = getBlockById(rowId);
    if (id === rowId) {
      if (!block?.position || !(block.start_date || block.target_date)) return undefined;
      return { row, left: block.position.marginLeft, right: block.position.marginLeft + block.position.width };
    }
    const left = date ? getPositionFromDateOnGantt(`${date}T00:00:00`, 0) : undefined;
    if (left === undefined || !block?.position) return undefined;
    return { row, left, right: left + dayWidth, isInsideOther: true };
  };

  const lines = new Map<string, TLine>();
  for (const edge of mode === "none" ? [] : relations) {
    const sourceRow = getRowId(edge.source_id, edge.source_project_id);
    const targetRow = getRowId(edge.target_id, edge.target_project_id);
    if (!sourceRow || !targetRow || sourceRow === targetRow) continue;
    const source = getPosition(edge.source_id, sourceRow, edge.source_date);
    const target = getPosition(edge.target_id, targetRow, edge.target_date);
    if (!source || !target) continue;
    let group = getRelationGroup(edge);
    // The bars already show the new dates while one is being dragged, the server does not know them yet
    if (group !== "blocked" && edge.is_active && edge.is_assessable && !source.isInsideOther && !target.isInsideOther) {
      const wait =
        edge.source_date && edge.source_date_with_buffer
          ? getDaysBetween(edge.source_date, edge.source_date_with_buffer) * dayWidth
          : 0;
      const isConflict =
        edge.relation_type === "start_before"
          ? target.left < source.left + wait
          : edge.relation_type === "finish_before"
            ? target.right < source.right + wait
            : target.left < source.right + wait;
      group = isConflict ? "conflict" : "planned";
    }
    // A work item that ends together with its parent leaves the bar at its end, like any other
    const sourceBar = getBlockById(sourceRow)?.position;
    const isAtEnd = !!sourceBar && Math.abs(sourceBar.marginLeft + sourceBar.width - source.right) < 1;
    const from = { ...source, isInsideOther: source.isInsideOther && !isAtEnd };
    const path = getDependencyPath(edge.relation_type, from, target, {
      rowHeight: BLOCK_HEIGHT,
      barHeight: BAR_HEIGHT,
    });
    if (!path) continue;
    // Several dependencies below two closed rows are one line, the worst of them decides
    const key = source.isInsideOther || target.isInsideOther ? `${sourceRow}:${targetRow}` : edge.id;
    const other = lines.get(key);
    const ids = [...(other?.ids ?? []), edge.id];
    if (!other || LAYERS.indexOf(group) > LAYERS.indexOf(other.group))
      lines.set(key, { edge, ids, group, path, rows: [sourceRow, targetRow] });
    else other.ids = ids;
  }

  const isHighlighted = ({ ids, rows }: TLine) =>
    (!!selectedId && ids.includes(selectedId)) || (!!activeBlockId && rows.includes(activeBlockId));
  const isAnyHighlighted = [...lines.values()].some(isHighlighted);
  const visible = [...lines.values()].filter((line) => {
    if (isHighlighted(line)) return true;
    if (mode === "hover") return false;
    return mode === "all" || line.group === "conflict" || line.group === "blocked";
  });
  const shown = sortBy(visible, isHighlighted, (line) => LAYERS.indexOf(line.group));

  const open = (id?: string) => {
    setSelectedId(id);
    setIsPanelOpen(true);
  };
  const close = () => {
    setIsPanelOpen(false);
    setSelectedId(undefined);
  };
  const select = (relation: TTimelineRelation) => {
    setSelectedId(relation.id);
    const row = getRowId(relation.target_id, relation.target_project_id);
    if (row)
      document
        .getElementById(`gantt-block-${row}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  };

  const count = (group: TRelationGroup) => relations.filter((relation) => getRelationGroup(relation) === group).length;
  const conflicts = count("conflict");
  const blocked = count("blocked");
  const summary = data && (
    <div className="flex flex-wrap items-center gap-1 text-12">
      {conflicts > 0 && (
        <button
          type="button"
          className="flex items-center gap-1 rounded-sm px-1.5 py-1 text-danger-primary hover:bg-danger-subtle"
          onClick={() => open()}
        >
          <TriangleAlert size={14} />
          {conflicts === 1 ? localText("1 date conflict") : localText("{count} date conflicts", { count: conflicts })}
        </button>
      )}
      {blocked > 0 && (
        <button
          type="button"
          className="rounded-sm px-1.5 py-1 text-warning-primary hover:bg-warning-subtle"
          onClick={() => open()}
        >
          {localText("{count} blocked", { count: blocked })}
        </button>
      )}
      {relations.length > 0 && (
        <button
          type="button"
          className="rounded-sm border border-subtle px-1.5 py-0.5 text-secondary hover:bg-layer-1"
          onClick={() => open()}
        >
          {localText("Overview")}
        </button>
      )}
    </div>
  );
  const summaryTarget = typeof document === "undefined" ? null : document.getElementById("timeline-dependency-summary");

  return (
    <>
      {summaryTarget ? createPortal(summary, summaryTarget) : summary}
      {error && (
        <p role="alert" className="sticky top-0 left-2 z-10 w-fit bg-surface-1 p-1 text-12 text-danger-primary">
          {t("planning.error")}
        </p>
      )}
      <svg
        className="pointer-events-none absolute top-0 left-0 z-[4] w-full overflow-visible"
        height={rowIds.length * BLOCK_HEIGHT}
        aria-label={t("planning.dependencies")}
        role="group"
        data-testid="timeline-dependencies"
      >
        <defs>
          {Object.entries(ARROWS).map(([name, color]) => (
            <marker
              key={name}
              id={`${markerId}-${name}`}
              className={color}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M 0 0.5 L 8 4 L 0 7.5 z" fill="currentColor" />
            </marker>
          ))}
        </defs>
        {shown.map((line) => {
          const { edge, group, path } = line;
          const highlighted = isHighlighted(line);
          const style = STYLES[group];
          const isCalm = group === "planned" || group === "done";
          const title =
            group === "conflict" && edge.date_conflict
              ? describeRelationConflict(edge, true)
              : [`${edge.source_name} → ${edge.target_name}`, describeBuffer(edge.buffer_days)]
                  .filter(Boolean)
                  .join(" · ");
          return (
            <g
              key={edge.id}
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- SVG has no button element
              role="button"
              tabIndex={0}
              aria-label={title}
              className={`transition-opacity focus-visible:outline focus-visible:outline-1 ${highlighted && isCalm ? "text-accent-primary" : style.color}`}
              opacity={highlighted ? 1 : style.opacity * (isAnyHighlighted ? 0.25 : 1)}
              onClick={() => open(edge.id)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                open(edge.id);
              }}
            >
              <title>{title}</title>
              <path
                d={path}
                fill="none"
                stroke="currentColor"
                strokeWidth={highlighted ? 2 : style.width}
                strokeDasharray={style.dash}
                markerEnd={`url(#${markerId}-${isCalm ? (highlighted ? "highlighted" : "calm") : group})`}
                data-relation-id={edge.id}
                data-group={group}
              />
              <path
                d={path}
                fill="none"
                stroke="transparent"
                strokeWidth={10}
                className="pointer-events-auto cursor-pointer"
              />
            </g>
          );
        })}
      </svg>
      {isPanelOpen && (
        <DependencyPanel
          workspace={workspace}
          relations={relations}
          selectedId={selectedId}
          onSelect={select}
          onClose={close}
        />
      )}
    </>
  );
});
