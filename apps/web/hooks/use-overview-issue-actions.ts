/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText, useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import type { IBlockUpdateDependencyData, TIssue } from "@plane/types";
import { EIssuesStoreType } from "@plane/types";
import { getResourceConflict } from "@/helpers/planning";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIssues } from "@/hooks/store/use-issues";
import { useUserPermissions } from "@/hooks/store/user";

export type TIssueActions = {
  isEditable: (issueId: string) => boolean;
  update: (issueId: string, data: Partial<TIssue>) => Promise<void>;
  updateDates: (updates: IBlockUpdateDependencyData[]) => Promise<void>;
};

/** Changes to work items in lists that show several projects at once */
export function useIssueActions(workspaceSlug: string): TIssueActions {
  const { t } = useTranslation();
  const { allowPermissions } = useUserPermissions();
  const { issues } = useIssues(EIssuesStoreType.PROJECT);
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const reportError = (failure: unknown) =>
    setToast({
      type: "error",
      title: t("error"),
      message: getResourceConflict(failure)
        ? t("planning.conflict")
        : localText("The change could not be saved. Please reload the page and try again."),
    });
  return {
    isEditable: (issueId) =>
      allowPermissions(
        [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
        EUserPermissionsLevel.PROJECT,
        workspaceSlug,
        getIssueById(issueId)?.project_id ?? undefined
      ),
    update: async (issueId, data) => {
      const projectId = getIssueById(issueId)?.project_id;
      if (projectId) await issues.updateIssue(workspaceSlug, projectId, issueId, data).catch(reportError);
    },
    updateDates: async (updates) => {
      const projectId = getIssueById(updates[0]?.id)?.project_id;
      if (projectId) await issues.updateIssueDates(workspaceSlug, updates, projectId).catch(reportError);
    },
  };
}
