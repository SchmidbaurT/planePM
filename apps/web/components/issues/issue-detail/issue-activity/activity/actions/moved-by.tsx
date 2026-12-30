/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { CalendarClock } from "lucide-react";
import { localText } from "@plane/i18n";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// components
import { IssueActivityBlockComponent } from "./";

type Props = { activityId: string; ends: "top" | "bottom" | undefined };

/** Says which work item was the reason for new dates. */
export const IssueMovedByActivity = observer(function IssueMovedByActivity({ activityId, ends }: Props) {
  const {
    activity: { getActivityById },
  } = useIssueDetail();
  const activity = getActivityById(activityId);

  if (!activity) return null;
  return (
    <IssueActivityBlockComponent
      icon={<CalendarClock className="size-3.5 text-secondary" aria-hidden="true" />}
      activityId={activityId}
      ends={ends}
    >
      {localText("moved the task because the dates of “{name}” changed.", { name: activity.new_value ?? "" })}
    </IssueActivityBlockComponent>
  );
});
