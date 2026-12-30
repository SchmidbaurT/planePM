/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProjectState } from "@/hooks/store/use-project-state";

export function useIssueBlocked(issueId: string) {
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getStateById } = useProjectState();
  const issue = getIssueById(issueId);
  return !!(issue?.is_blocked || (issue?.state_id && getStateById(issue.state_id)?.is_blocked));
}
