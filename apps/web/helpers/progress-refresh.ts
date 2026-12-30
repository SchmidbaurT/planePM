/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { hasPendingIssueWrites, onIssueWrite } from "./issue-writes";

type TProject = { workspaceSlug: string; projectId: string };
type TLoad = (project: TProject, issueIds: string[]) => Promise<void>;

const CHUNK_SIZE = 50;

/**
 * Fetches the progress of work items again after a change. The server works it out, a change can reach
 * every parent above. Waits until nothing is being saved, otherwise an old answer would undo a newer change.
 */
export const createProgressRefresh = (load: TLoad) => {
  const waiting = new Map<string, TProject & { ids: Set<string> }>();
  let isRunning = false;

  const run = async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      while (waiting.size > 0 && !hasPendingIssueWrites()) {
        const batch = [...waiting.values()];
        waiting.clear();
        for (const { ids, ...project } of batch) {
          const issueIds = [...ids];
          for (let start = 0; start < issueIds.length; start += CHUNK_SIZE) {
            // Without an answer the list keeps its values, its own refresh brings the right ones later
            // oxlint-disable-next-line no-await-in-loop
            await load(project, issueIds.slice(start, start + CHUNK_SIZE)).catch(() => undefined);
          }
        }
      }
    } finally {
      isRunning = false;
    }
  };

  onIssueWrite((phase) => {
    if (phase === "end") void run();
  });

  return (workspaceSlug: string, projectId: string, issueIds: string[]) => {
    if (issueIds.length === 0) return;
    const entry = waiting.get(projectId) ?? { workspaceSlug, projectId, ids: new Set<string>() };
    issueIds.forEach((id) => entry.ids.add(id));
    waiting.set(projectId, entry);
    void run();
  };
};
