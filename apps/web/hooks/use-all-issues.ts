/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext, useEffect, useRef } from "react";
import useSWR from "swr";
import type { TIssue } from "@plane/types";
import { onIssueWrite } from "@/helpers/issue-writes";
import { useWorkspaceIssueProperties } from "@/hooks/use-workspace-issue-properties";
import { StoreContext } from "@/lib/store-context";
import { IssueService } from "@/services/issue";
import { WorkspaceService } from "@/services/workspace.service";

const issueService = new IssueService();
const workspaceService = new WorkspaceService();
const PAGE_SIZE = 500;
/** A list that is never complete because someone keeps on saving must not be fetched forever. */
const MAX_ATTEMPTS = 5;

type TPage = { results: unknown; next_page_results?: boolean };

/** Puts all pages of a list into the store and returns the ids, so that every change shows at once. */
const useLoadedIssues = (key: string[], loadPage: (params: { per_page: string; cursor: string }) => Promise<TPage>) => {
  const { addIssue } = useContext(StoreContext).issue.issues;
  const writes = useRef(0);
  useEffect(
    () =>
      onIssueWrite(() => {
        writes.current += 1;
      }),
    []
  );

  return useSWR(
    key,
    async () => {
      const load = async () => {
        const issues: TIssue[] = [];
        for (let page = 0; ; page++) {
          // oxlint-disable-next-line no-await-in-loop -- the next page is only known to exist after this one
          const response = await loadPage({ per_page: `${PAGE_SIZE}`, cursor: `${PAGE_SIZE}:${page}:0` });
          issues.push(...(response.results as TIssue[]));
          if (!response.next_page_results) return issues;
        }
      };
      for (let attempt = 1; ; attempt++) {
        const before = writes.current;
        // oxlint-disable-next-line no-await-in-loop -- again when something was saved while it was on its way
        const issues = await load();
        if (before === writes.current || attempt === MAX_ATTEMPTS) {
          addIssue(issues);
          return issues.map(({ id }) => id);
        }
      }
    },
    // Changes of colleagues show up when coming back to the window, like in the lists
    { revalidateOnFocus: true, focusThrottleInterval: 60_000 }
  );
};

/** All work items of the project, whatever filters the lists have. */
export const useAllIssues = (workspaceSlug: string, projectId: string) =>
  useLoadedIssues(["project-plan", workspaceSlug, projectId], (params) =>
    issueService.getIssues(workspaceSlug, projectId, { ...params, sub_issue: true, order_by: "sort_order" })
  );

type TFilter = { phase: string } | { execution: "external" } | { assignees: string };

const useOpenIssues = (workspaceSlug: string, filter: TFilter) => {
  // The labels of all projects and the like, for when one of the work items is opened
  useWorkspaceIssueProperties(workspaceSlug);
  return useLoadedIssues(["project-plan", workspaceSlug, ...Object.entries(filter).flat()], (params) =>
    workspaceService.getViewIssues(workspaceSlug, {
      ...params,
      ...filter,
      state_group: "backlog,unstarted,started",
      order_by: "target_date",
    })
  );
};

/** What is still to do in a phase, from every project the user is a member of. */
export const usePhaseIssues = (workspaceSlug: string, phaseId: string) =>
  useOpenIssues(workspaceSlug, { phase: phaseId });

/** What suppliers still have to do, from every project the user is a member of. */
export const useExternalIssues = (workspaceSlug: string) => useOpenIssues(workspaceSlug, { execution: "external" });

/** What is still to do for a person, from every project the user is a member of. */
export const useAssignedIssues = (workspaceSlug: string, userId: string) =>
  useOpenIssues(workspaceSlug, { assignees: userId });
