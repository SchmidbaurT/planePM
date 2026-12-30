/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { CalendarDays } from "lucide-react";
import { getCalendarHints } from "@/helpers/work-calendar";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useWorkCalendar } from "@/hooks/use-work-calendar";

/** Says on the page of a work item that it falls into a company vacation or begins on a holiday. */
export const CalendarNotice = observer(function CalendarNotice({ issueId }: { issueId: string }) {
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getStateById } = useProjectState();
  const { days } = useWorkCalendar();
  const issue = getIssueById(issueId);
  const group = getStateById(issue?.state_id)?.group;
  if (!issue || group === "completed" || group === "cancelled") return null;
  const hints = getCalendarHints(issue.start_date, issue.target_date, days);
  if (hints.length === 0) return null;
  return (
    <ul className="space-y-1 rounded-md bg-layer-1 px-3 py-2 text-13 text-secondary">
      {hints.map((hint) => (
        <li key={hint} className="flex items-start gap-2">
          <CalendarDays size={14} className="mt-0.5 shrink-0" />
          {hint}
        </li>
      ))}
    </ul>
  );
});
