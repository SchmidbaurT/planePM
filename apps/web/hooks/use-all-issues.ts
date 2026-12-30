/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext, useEffect, useRef } from "react";
import useSWR from "swr";
import type { TIssue } from "@plane/types";
import { onIssueWrite } from "@/helpers/issue-writes";
import { StoreContext } from "@/lib/store-context";
import { IssueService } from "@/services/issue";

const issueService = new IssueService();
const PAGE_SIZE = 500;
/** A list that is never complete because someone keeps on saving must not be fetched forever. */
const MAX_ATTEMPTS = 5;

/**
 * All work items of the project, whatever filters the lists have. Puts them into the store and returns their
 * ids, so that every change shows here at once.
 */
export const useAllIssues = (workspaceSlug: string, projectId: string) => {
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
    ["project-plan", workspaceSlug, projectId],
    async () => {
      const load = async () => {
        const issues: TIssue[] = [];
        for (let page = 0; ; page++) {
          // oxlint-disable-next-line no-await-in-loop -- the next page is only known to exist after this one
          const response = await issueService.getIssues(workspaceSlug, projectId, {
            per_page: `${PAGE_SIZE}`,
            cursor: `${PAGE_SIZE}:${page}:0`,
            sub_issue: true,
            order_by: "sort_order",
          });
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
