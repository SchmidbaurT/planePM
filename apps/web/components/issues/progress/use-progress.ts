/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
import type { TIssue } from "@plane/types";
import { formatProgress, getShownProgress } from "@/helpers/issue-progress";
import { useProjectState } from "@/hooks/store/use-project-state";

/** What a work item shows as its progress and why. Call it inside an observer. */
export const useProgress = (issue: TIssue) => {
  const { getStateById, getProjectStates } = useProjectState();
  const { currentLocale } = useTranslation();
  const state = getStateById(issue.state_id);
  const states = getProjectStates(issue.project_id);
  const value = getShownProgress(issue, state);
  const isDone = state?.group === "completed";

  return {
    value,
    text: formatProgress(value, currentLocale),
    state,
    states,
    isDone,
    isCalculated: !isDone && !!issue.is_progress_calculated,
    isCancelled: state?.group === "cancelled",
  };
};
