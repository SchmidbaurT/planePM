/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { ControlLink } from "@plane/blocks/layout";
import { localText } from "@plane/i18n";
import type { IIssueDisplayProperties } from "@plane/types";
import { cn, generateWorkItemLink, renderFormattedDate } from "@plane/utils";
import { IssueProperties } from "@/components/issues/issue-layouts/properties";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { isOverdue } from "@/helpers/external-work";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { usePhase } from "@/hooks/store/use-phase";
import { useProject } from "@/hooks/store/use-project";
import useIssuePeekOverviewRedirection from "@/hooks/use-issue-peek-overview-redirection";
import type { TIssueActions } from "@/hooks/use-overview-issue-actions";
import { usePlatformOS } from "@/hooks/use-platform-os";

const PROPERTIES: IIssueDisplayProperties = { state: true, progress: true, due_date: true };

/** A task on the home page: what, for which project, and what is changed most often */
export const HomeIssueRow = observer(function HomeIssueRow({
  workspaceSlug,
  issueId,
  actions,
  isPhaseShown = true,
  isSupplierShown = false,
}: {
  workspaceSlug: string;
  issueId: string;
  actions: TIssueActions;
  isPhaseShown?: boolean;
  isSupplierShown?: boolean;
}) {
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getProjectById, getProjectIdentifierById } = useProject();
  const { getPhaseById } = usePhase();
  const { handleRedirection } = useIssuePeekOverviewRedirection();
  const { isMobile } = usePlatformOS();
  const issue = getIssueById(issueId);
  if (!issue?.project_id) return null;
  const phase = getPhaseById(issue.phase_id);
  return (
    <ControlLink
      id={`home-issue-${issue.id}`}
      href={generateWorkItemLink({
        workspaceSlug,
        projectId: issue.project_id,
        issueId: issue.id,
        projectIdentifier: getProjectIdentifierById(issue.project_id),
        sequenceId: issue.sequence_id,
      })}
      onClick={() => handleRedirection(workspaceSlug, issue, isMobile)}
      className="flex flex-col gap-1.5 border-b border-subtle px-4 py-2 text-13 last:border-b-0 hover:bg-layer-1 sm:flex-row sm:items-center"
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {isPhaseShown && phase && <PhaseBadge phase={phase} />}
        <span className="min-w-0">
          <span className="block truncate font-medium" title={issue.name}>
            {issue.name}
          </span>
          <span className="block truncate text-11 text-tertiary">
            {[getProjectById(issue.project_id)?.name, isSupplierShown && issue.supplier].filter(Boolean).join(", ")}
          </span>
          {isSupplierShown && issue.returns_on && (
            <span
              className={cn("block truncate text-11 text-tertiary", {
                "text-danger-primary": isOverdue(issue.returns_on),
              })}
            >
              {localText("Expected back on {date}", { date: renderFormattedDate(issue.returns_on) ?? "" })}
            </span>
          )}
        </span>
      </span>
      <IssueProperties
        className="flex shrink-0 flex-wrap items-center gap-1.5 whitespace-nowrap"
        issue={issue}
        isReadOnly={!actions.isEditable(issue.id)}
        updateIssue={async (_, id, data) => actions.update(id, data)}
        displayProperties={PROPERTIES}
        activeLayout="List"
      />
    </ControlLink>
  );
});
