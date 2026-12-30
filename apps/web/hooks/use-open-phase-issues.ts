/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { usePhaseIssues } from "@/hooks/use-all-issues";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProjectState } from "@/hooks/store/use-project-state";

/** What is still to do in a phase. The page of the phase and the home page count by the same rule. */
export function useOpenPhaseIssues(workspaceSlug: string, phaseId: string) {
  const { data: issueIds, error } = usePhaseIssues(workspaceSlug, phaseId);
  const { getStateById } = useProjectState();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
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
  return { open, single, isLoaded: !!issueIds, error };
}
