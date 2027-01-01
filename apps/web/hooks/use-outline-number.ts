/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { useParams } from "next/navigation";
import useSWR, { useSWRConfig } from "swr";
import { hasPendingIssueWrites, onIssueWrite } from "@/helpers/issue-writes";
import { planningService } from "@/services/planning.service";

const KEY = "outline-numbers";
/** Several changes in a row, like moving a parent with its parts, are followed by one request */
const DELAY = 250;

/** The number that says where a work item stands in its project, like 1.2.1. Fetched once per project. */
export const useOutlineNumber = (projectId: string | null | undefined, issueId: string | undefined) => {
  const { workspaceSlug } = useParams();
  const { data } = useSWR(
    workspaceSlug && projectId && issueId ? [KEY, String(workspaceSlug), projectId] : null,
    ([, workspace, project]) => planningService.outlineNumbers(workspace, project),
    { revalidateIfStale: false, focusThrottleInterval: 60_000 }
  );
  return issueId ? data?.[issueId] : undefined;
};

/** Moving, adding or deleting a work item changes the numbers of others too. Used once for the whole app. */
export const useFreshOutlineNumbers = () => {
  const { mutate } = useSWRConfig();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = onIssueWrite((step) => {
      if (step !== "end") return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!hasPendingIssueWrites()) void mutate((key) => Array.isArray(key) && key[0] === KEY);
      }, DELAY);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [mutate]);
};
