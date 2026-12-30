/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { TriangleAlert } from "lucide-react";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { TTimelineRelation } from "@plane/types";
import { describeRelationConflict } from "@/helpers/timeline-dependencies";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useDateConflicts } from "@/hooks/use-project-relations";

/** A small sign next to a work item that starts too early. Shows nothing when all is well. */
export const DateConflictSign = observer(function DateConflictSign({
  projectId,
  issueId,
  phaseIssueIds,
  isClosed = false,
}: {
  projectId: string | null | undefined;
  issueId?: string;
  /** For the row of a phase: everything that belongs to it */
  phaseIssueIds?: Set<string>;
  /** The row also stands for the work items below it, because they are not shown */
  isClosed?: boolean;
}) {
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const isConcerned = ({ target_id }: TTimelineRelation) => {
    if (phaseIssueIds) return phaseIssueIds.has(target_id);
    const seen = new Set<string>();
    for (let id: string | null | undefined = target_id; id && !seen.has(id); id = getIssueById(id)?.parent_id) {
      if (id === issueId) return true;
      if (!isClosed) return false;
      seen.add(id);
    }
    return false;
  };
  const texts = useDateConflicts(projectId)
    .filter(isConcerned)
    .map((relation) => describeRelationConflict(relation, isClosed));
  if (texts.length === 0) return null;
  const label = texts.length > 3 ? [...texts.slice(0, 3), "…"].join(" ") : texts.join(" ");
  return (
    <Tooltip label={label} layout="stacked">
      <span role="img" aria-label={label} className="mx-1 inline-flex shrink-0 text-danger-primary">
        <TriangleAlert size={14} />
      </span>
    </Tooltip>
  );
});

/** The same as a sentence, for the page of the work item. */
export function DateConflictNotice({ projectId, issueId }: { projectId: string; issueId: string }) {
  const conflicts = useDateConflicts(projectId).filter(({ target_id }) => target_id === issueId);
  if (conflicts.length === 0) return null;
  return (
    <ul className="space-y-1 rounded-md bg-danger-subtle px-3 py-2 text-13 text-danger-primary">
      {conflicts.map((relation) => (
        <li key={relation.id} className="flex items-start gap-2">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          {describeRelationConflict(relation)}
        </li>
      ))}
    </ul>
  );
}
