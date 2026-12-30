/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { observer } from "mobx-react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
import { localText } from "@plane/i18n";
import type { TPhase } from "@plane/types";
import { cn } from "@plane/utils";
import { BLOCK_HEIGHT } from "@/components/gantt-chart/constants";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { DateConflictSign } from "@/components/schedule/date-conflict";
import type { TPhaseState, TPhaseSummary } from "@/helpers/phase-plan";
import { getDaysBetween } from "@/helpers/timeline-dependencies";
import { useMember } from "@/hooks/store/use-member";
import { useTimeLineChartStore } from "@/hooks/use-timeline-chart";
import { describeDeviation, getStateLabel } from "./phase-bar";

const STATE_COLORS: Record<TPhaseState, string> = {
  empty: "text-tertiary",
  planned: "text-tertiary",
  running: "text-accent-primary",
  late: "text-danger-primary",
  done: "text-success-primary",
};

type DropProps = {
  rowId: string;
  phaseId: string | null;
  /** Set for work items that may be moved to another phase */
  issueId?: string;
  isDropAllowed: boolean;
  onMove: (issueId: string, phaseId: string | null) => void;
  children: React.ReactNode;
};

/** A row that work items can be dropped on, which moves them to its phase. */
export function PlanRow({ rowId, phaseId, issueId, isDropAllowed, onMove, children }: DropProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [isOver, setIsOver] = useState(false);
  const move = useRef(onMove);
  useEffect(() => {
    move.current = onMove;
  }, [onMove]);
  useEffect(() => {
    const element = ref.current;
    if (!element || !isDropAllowed) return;
    const dropTarget = dropTargetForElements({
      element,
      canDrop: ({ source }) => source.data.dragInstanceId === "PLAN_ISSUE" && source.data.phaseId !== phaseId,
      onDragEnter: () => setIsOver(true),
      onDragLeave: () => setIsOver(false),
      onDrop: ({ source }) => {
        setIsOver(false);
        move.current(String(source.data.issueId), phaseId);
      },
    });
    if (!issueId) return dropTarget;
    return combine(
      dropTarget,
      draggable({ element, getInitialData: () => ({ dragInstanceId: "PLAN_ISSUE", issueId, phaseId }) })
    );
  }, [rowId, phaseId, issueId, isDropAllowed]);
  return (
    <div ref={ref} id={`plan-row-${rowId}`} className={cn({ "bg-accent-primary/10": isOver })}>
      {children}
    </div>
  );
}

type Props = {
  rowId: string;
  projectId: string;
  /** Null for the work items without a phase */
  phase: TPhase | null;
  summary: TPhaseSummary;
  issueIds: Set<string>;
  ownerId: string | null | undefined;
  isOpen: boolean;
  isEditable: boolean;
  onToggle: () => void;
  onAdd: () => void;
  onPlan: () => void;
  onHide: () => void;
};

export const PhaseRow = observer(function PhaseRow(props: Props) {
  const { rowId, projectId, phase, summary, issueIds, ownerId, isOpen, isEditable } = props;
  const { onToggle, onAdd, onPlan, onHide } = props;
  const { getUserDetails } = useMember();
  const { updateActiveBlockId, isBlockActive } = useTimeLineChartStore();
  const owner = ownerId ? getUserDetails(ownerId)?.display_name : undefined;
  const name = phase?.name ?? localText("No phase");
  const hasTasks = issueIds.size > 0;
  const days =
    summary.start_date && summary.end_date ? getDaysBetween(summary.start_date, summary.end_date) + 1 : undefined;

  return (
    <div
      className={cn("group/phase relative flex items-center gap-1.5 border-t border-subtle bg-layer-1/60 pr-4 pl-2", {
        "bg-layer-1": isBlockActive(rowId),
      })}
      style={{ height: BLOCK_HEIGHT }}
      onMouseEnter={() => updateActiveBlockId(rowId)}
      onMouseLeave={() => updateActiveBlockId(null)}
    >
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left disabled:cursor-default"
        aria-expanded={hasTasks ? isOpen : undefined}
        disabled={!hasTasks}
        onClick={onToggle}
      >
        <span className="flex size-5 shrink-0 items-center justify-center">
          {hasTasks && (isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />)}
        </span>
        {phase && <PhaseBadge phase={phase} />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-13 font-medium">{name}</span>
          <span className="block truncate text-11 text-tertiary">
            <span className={STATE_COLORS[summary.state]}>{getStateLabel(summary.state)}</span>
            {hasTasks && ` · ${summary.progress} %`}
            {owner && ` · ${owner}`}
          </span>
        </span>
      </button>
      {!isOpen && <DateConflictSign projectId={projectId} phaseIssueIds={issueIds} isClosed />}
      <span className="min-w-14 shrink-0 text-right text-13 text-secondary">
        {days !== undefined && (
          <span className="block">
            {days} {localText(days === 1 ? "day" : "days")}
          </span>
        )}
        {summary.deviation !== 0 && (
          <span
            className={cn("block text-11", summary.deviation > 0 ? "text-danger-primary" : "text-tertiary")}
            title={describeDeviation(summary.deviation)}
          >
            {summary.deviation > 0 ? "+" : "−"}
            {Math.abs(summary.deviation)}
          </span>
        )}
      </span>
      {isEditable && (
        <span className="absolute inset-y-0 right-3 flex min-w-16 items-center justify-end bg-layer-1 opacity-0 group-hover/phase:opacity-100 has-[:focus-visible]:opacity-100 has-[[data-popup-open]]:opacity-100">
          <button
            type="button"
            className="flex size-6 items-center justify-center rounded-sm hover:bg-layer-2"
            title={localText("New task in “{name}”", { name })}
            aria-label={localText("New task in “{name}”", { name })}
            onClick={onAdd}
          >
            <Plus size={14} />
          </button>
          {phase && (
            <Menu>
              <MenuTrigger
                render={
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label={localText("Options for “{name}”", { name })}
                    icon={<Icon icon={MoreHorizontalOutline} />}
                  />
                }
              />
              <MenuContent align="end">
                <MenuItem label={localText("Plan phase")} onClick={onPlan} />
                <MenuItem
                  label={localText("Not needed in this project")}
                  disabled={hasTasks}
                  description={hasTasks ? localText("Only possible without tasks") : undefined}
                  onClick={onHide}
                />
              </MenuContent>
            </Menu>
          )}
        </span>
      )}
    </div>
  );
});
