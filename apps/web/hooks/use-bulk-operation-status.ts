/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useParams } from "next/navigation";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { EIssuesStoreType } from "@plane/types";
import { useUserPermissions } from "@/hooks/store/user";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";

const STORES = new Set([
  EIssuesStoreType.PROJECT,
  EIssuesStoreType.PROJECT_VIEW,
  EIssuesStoreType.MODULE,
  EIssuesStoreType.CYCLE,
]);

/** Several work items can be changed at once within a project, by everyone who may plan it. */
export const useBulkOperationStatus = () => {
  const { workspaceSlug, projectId } = useParams();
  const storeType = useIssueStoreType();
  const { allowPermissions } = useUserPermissions();
  return (
    !!projectId &&
    STORES.has(storeType) &&
    allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspaceSlug?.toString(),
      projectId.toString()
    )
  );
};
