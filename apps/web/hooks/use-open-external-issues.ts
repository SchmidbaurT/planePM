/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useExternalIssues } from "@/hooks/use-all-issues";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProjectState } from "@/hooks/store/use-project-state";

/** What suppliers still have to do */
export function useOpenExternalIssues(workspaceSlug: string) {
  const { data: issueIds, error } = useExternalIssues(workspaceSlug);
  const { getStateById } = useProjectState();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  // A work item leaves the page as soon as it is done or done in-house again
  const open = (issueIds ?? []).flatMap((id) => {
    const issue = getIssueById(id);
    const group = getStateById(issue?.state_id)?.group;
    const isOpen = issue && !issue.archived_at && issue.execution === "external";
    return isOpen && group !== "completed" && group !== "cancelled" ? [issue] : [];
  });
  // What only sums up others is left out until these are done
  const parents = new Set(open.map(({ parent_id }) => parent_id));
  const single = open.filter(({ id }) => !parents.has(id));
  return { issues: single, isLoaded: !!issueIds, error };
}
