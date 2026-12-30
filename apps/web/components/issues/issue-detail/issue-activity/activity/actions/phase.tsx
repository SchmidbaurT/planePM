/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { StackLayersOutline } from "@makeplane/propel/icons";
import { localText } from "@plane/i18n";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// components
import { IssueActivityBlockComponent } from "./";

type Props = { activityId: string; ends: "top" | "bottom" | undefined };

export const IssuePhaseActivity = observer(function IssuePhaseActivity({ activityId, ends }: Props) {
  const {
    activity: { getActivityById },
  } = useIssueDetail();
  const activity = getActivityById(activityId);

  if (!activity) return null;
  return (
    <IssueActivityBlockComponent
      icon={<StackLayersOutline className="size-3.5 text-secondary" aria-hidden="true" />}
      activityId={activityId}
      ends={ends}
    >
      {activity.new_value
        ? localText("set the phase to {name}.", { name: activity.new_value })
        : localText("removed the phase {name}.", { name: activity.old_value ?? "" })}
    </IssueActivityBlockComponent>
  );
});
