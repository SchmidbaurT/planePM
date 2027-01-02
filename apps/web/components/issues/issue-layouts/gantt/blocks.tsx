/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { createContext, useContext } from "react";
import { ChevronDown, ChevronRight, Truck } from "lucide-react";
import { observer } from "mobx-react";
import { localText, useTranslation } from "@plane/i18n";
import { useParams } from "next/navigation";
// plane imports
import { Popover, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { ControlLink } from "@plane/blocks/layout";
import { findTotalDaysInRange, generateWorkItemLink } from "@plane/utils";
// components
import { SIDEBAR_WIDTH } from "@/components/gantt-chart/constants";
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { DateConflictSign } from "@/components/schedule/date-conflict";
import { EXTERNAL_STRIPES } from "@/helpers/external-work";
import { getShownProgress } from "@/helpers/issue-progress";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIssues } from "@/hooks/store/use-issues";
import { usePhase } from "@/hooks/store/use-phase";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import useIssuePeekOverviewRedirection from "@/hooks/use-issue-peek-overview-redirection";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import { WorkItemPreviewCard } from "../../preview-card";
import { getBlockViewDetails } from "../utils";
import type { GanttStoreType } from "./base-gantt-root";

type Props = {
  issueId: string;
  isEpic?: boolean;
  /** Instead of the colour of the state */
  color?: string;
};

export const IssueTimelineHierarchyContext = createContext<{
  expanded: Set<string>;
  depths: Record<string, number>;
  toggle: (id: string) => void;
  /** Where not every sub-work item is shown below its parent */
  hasChildren?: (id: string) => boolean;
  /** Where the rows are already below their phase */
  isByPhase?: boolean;
} | null>(null);

export const IssueGanttBlock = observer(function IssueGanttBlock(props: Props) {
  const { issueId, isEpic, color } = props;
  // router
  const { workspaceSlug: routerWorkspaceSlug } = useParams();
  const workspaceSlug = routerWorkspaceSlug?.toString();
  // store hooks
  const { getProjectStates } = useProjectState();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  // hooks
  const { isMobile } = usePlatformOS();
  const { handleRedirection } = useIssuePeekOverviewRedirection(isEpic);
  const storeType = useIssueStoreType() as GanttStoreType;
  const { issuesFilter } = useIssues(storeType);
  const isProgressShown = issuesFilter?.issueFilters?.displayProperties?.progress ?? true;

  // derived values
  const issueDetails = getIssueById(issueId);
  const stateDetails =
    issueDetails && getProjectStates(issueDetails?.project_id)?.find((state) => state?.id == issueDetails?.state_id);

  const progress = getShownProgress(issueDetails, stateDetails);

  const { blockStyle } = getBlockViewDetails(issueDetails, color ?? stateDetails?.color ?? "");

  const handleIssuePeekOverview = () => handleRedirection(workspaceSlug, issueDetails, isMobile);

  // oxlint-disable-next-line no-unused-vars -- unchanged from Plane
  const duration = findTotalDaysInRange(issueDetails?.start_date, issueDetails?.target_date) || 0;

  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={100}
        render={
          // oxlint-disable-next-line jsx_a11y/click-events-have-key-events oxlint-disable-next-line jsx_a11y/no-static-element-interactions
          <div
            id={`issue-${issueId}`}
            className={`space-between relative flex h-full w-full cursor-pointer items-center rounded-sm ${stateDetails?.is_blocked ? "border-danger-strong bg-danger-subtle text-danger-primary" : ""}`}
            style={
              stateDetails?.is_blocked
                ? { ...blockStyle, backgroundColor: undefined, borderColor: undefined, color: undefined }
                : blockStyle
            }
            onClick={handleIssuePeekOverview}
          >
            <div className="absolute top-0 left-0 h-full w-full bg-surface-1/50" />
            {issueDetails?.execution === "external" && (
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-sm"
                style={{ background: EXTERNAL_STRIPES }}
              />
            )}
            {isProgressShown && progress > 0 && (
              <div
                className={`absolute top-0 left-0 h-full rounded-l-sm ${progress === 100 ? "rounded-r-sm" : ""} ${stateDetails?.is_blocked ? "bg-danger-primary" : ""}`}
                style={{
                  width: `${progress}%`,
                  opacity: 0.4,
                  backgroundColor: stateDetails?.is_blocked ? undefined : (color ?? stateDetails?.color),
                }}
              />
            )}
            <div
              className="sticky w-auto flex-1 truncate overflow-hidden px-2.5 py-1 text-body-xs-regular text-primary"
              style={{ left: `min(${SIDEBAR_WIDTH}px, 45vw)` }}
            >
              {issueDetails?.execution === "external" && (
                <Truck size={13} className="mr-1 inline-block" aria-label={localText("External")} />
              )}
              {issueDetails?.name}
            </div>
          </div>
        }
      />
      <PopoverContent side="bottom" align="start" sideOffset={8}>
        {issueDetails && issueDetails?.project_id && (
          <WorkItemPreviewCard
            projectId={issueDetails.project_id}
            stateDetails={{
              id: issueDetails.state_id ?? undefined,
            }}
            workItem={issueDetails}
            progress={progress}
          />
        )}
      </PopoverContent>
    </Popover>
  );
});

// rendering issues on gantt sidebar
export const IssueGanttSidebarBlock = observer(function IssueGanttSidebarBlock(props: Props) {
  const { issueId, isEpic = false } = props;
  const hierarchy = useContext(IssueTimelineHierarchyContext);
  const { t } = useTranslation();
  // router
  const { workspaceSlug: routerWorkspaceSlug } = useParams();
  const workspaceSlug = routerWorkspaceSlug?.toString();
  // store hooks
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { isMobile } = usePlatformOS();
  const storeType = useIssueStoreType() as GanttStoreType;
  const { issuesFilter } = useIssues(storeType);
  const { getProjectIdentifierById } = useProject();
  const { getPhaseById } = usePhase();

  // handlers
  const { handleRedirection } = useIssuePeekOverviewRedirection(isEpic);

  // derived values
  const issueDetails = getIssueById(issueId);
  const projectIdentifier = getProjectIdentifierById(issueDetails?.project_id);
  const phase = getPhaseById(issueDetails?.phase_id);

  // A closed row also stands for the work items below it
  const hasChildren = hierarchy?.hasChildren?.(issueId) ?? (issueDetails?.sub_issues_count ?? 0) > 0;
  const isClosed = !!hierarchy && !hierarchy.expanded.has(issueId) && hasChildren;

  const handleIssuePeekOverview = (e: any) => {
    e.stopPropagation(true);
    e.preventDefault();
    handleRedirection(workspaceSlug, issueDetails, isMobile);
  };

  const workItemLink = generateWorkItemLink({
    workspaceSlug,
    projectId: issueDetails?.project_id,
    issueId,
    projectIdentifier,
    sequenceId: issueDetails?.sequence_id,
    isEpic,
  });

  return (
    <div className="flex min-w-0 items-center gap-1" style={{ paddingLeft: (hierarchy?.depths[issueId] ?? 0) * 16 }}>
      {hierarchy && !isEpic && hasChildren ? (
        <button
          type="button"
          className="flex size-6 shrink-0 items-center justify-center rounded-sm hover:bg-layer-1"
          aria-label={t("common.sub_work_items")}
          title={t("common.sub_work_items")}
          aria-expanded={hierarchy.expanded.has(issueId)}
          onClick={() => hierarchy.toggle(issueId)}
        >
          {hierarchy.expanded.has(issueId) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
      ) : hierarchy ? (
        <span className="size-6 shrink-0" />
      ) : null}
      <ControlLink
        id={`issue-${issueId}`}
        href={workItemLink}
        onClick={handleIssuePeekOverview}
        className="line-clamp-1 w-full cursor-pointer text-body-xs-regular text-primary"
        disabled={!!issueDetails?.tempId}
      >
        <div className="relative flex h-full w-full cursor-pointer items-center gap-2">
          {issueDetails?.project_id && (
            <IssueIdentifier
              issueId={issueDetails.id}
              projectId={issueDetails.project_id}
              size="xs"
              variant="tertiary"
              isCompact
              displayProperties={issuesFilter?.issueFilters?.displayProperties}
            />
          )}
          {phase && !hierarchy?.isByPhase && (issuesFilter?.issueFilters?.displayProperties?.phase ?? true) && (
            <PhaseBadge phase={phase} />
          )}
          <Tooltip label={issueDetails?.name ?? ""} layout="stacked" disabled={isMobile}>
            <span className="flex-grow truncate text-body-xs-medium">{issueDetails?.name}</span>
          </Tooltip>
        </div>
      </ControlLink>
      {!isEpic && <DateConflictSign projectId={issueDetails?.project_id} issueId={issueId} isClosed={isClosed} />}
    </div>
  );
});
