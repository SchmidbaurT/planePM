/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { ControlLink } from "@plane/blocks/layout";
import type { IIssueDisplayProperties } from "@plane/types";
import { cn, generateWorkItemLink } from "@plane/utils";
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
import { IssueProperties } from "@/components/issues/issue-layouts/properties";
import { DateConflictSign } from "@/components/schedule/date-conflict";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { usePhase } from "@/hooks/store/use-phase";
import { useProject } from "@/hooks/store/use-project";
import useIssuePeekOverviewRedirection from "@/hooks/use-issue-peek-overview-redirection";
import { usePlatformOS } from "@/hooks/use-platform-os";
import type { TIssueActions } from "@/hooks/use-overview-issue-actions";

const PROPERTIES: IIssueDisplayProperties = {
  state: true,
  progress: true,
  priority: true,
  start_date: true,
  due_date: true,
  assignee: true,
};

type Props = {
  workspaceSlug: string;
  issueId: string;
  /** Left out where the group already says it */
  isProjectShown: boolean;
  actions: TIssueActions;
};

export const PhaseIssueRow = observer(function PhaseIssueRow(props: Props) {
  const { workspaceSlug, issueId, isProjectShown, actions } = props;
  const {
    issue: { getIssueById },
    getIsIssuePeeked,
  } = useIssueDetail();
  const { getProjectById, getProjectIdentifierById } = useProject();
  const { getPhaseById } = usePhase();
  const { handleRedirection } = useIssuePeekOverviewRedirection();
  const { isMobile } = usePlatformOS();
  const issue = getIssueById(issueId);
  if (!issue?.project_id) return null;
  const parent = issue.parent_id ? getIssueById(issue.parent_id) : undefined;
  const origin = [
    isProjectShown && getProjectById(issue.project_id)?.name,
    // A parent with the name of the phase says nothing new
    parent?.name !== getPhaseById(issue.phase_id)?.name && parent?.name,
  ]
    .filter(Boolean)
    .join(" › ");
  return (
    <ControlLink
      id={`phase-issue-${issue.id}`}
      href={generateWorkItemLink({
        workspaceSlug,
        projectId: issue.project_id,
        issueId: issue.id,
        projectIdentifier: getProjectIdentifierById(issue.project_id),
        sequenceId: issue.sequence_id,
      })}
      onClick={() => handleRedirection(workspaceSlug, issue, isMobile)}
      className={cn(
        "flex min-h-11 flex-col gap-2 border-b border-subtle px-5 py-2.5 text-13 hover:bg-layer-1 lg:flex-row lg:items-center",
        { "bg-layer-1": getIsIssuePeeked(issue.id) }
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <IssueIdentifier
          issueId={issue.id}
          projectId={issue.project_id}
          size="xs"
          variant="tertiary"
          displayProperties={{ key: true }}
        />
        <span className="min-w-0">
          <span className="block truncate font-medium" title={issue.name}>
            {issue.name}
          </span>
          {origin && <span className="block truncate text-11 text-tertiary">{origin}</span>}
        </span>
        <DateConflictSign projectId={issue.project_id} issueId={issue.id} />
      </span>
      <IssueProperties
        className="flex shrink-0 flex-wrap items-center gap-2 whitespace-nowrap lg:flex-nowrap"
        issue={issue}
        isReadOnly={!actions.isEditable(issue.id)}
        updateIssue={async (_, id, data) => actions.update(id, data)}
        displayProperties={PROPERTIES}
        activeLayout="List"
      />
    </ControlLink>
  );
});
