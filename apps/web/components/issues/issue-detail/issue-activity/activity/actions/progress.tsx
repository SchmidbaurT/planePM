/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { TrendUpOutline } from "@makeplane/propel/icons";
import { localText, useTranslation } from "@plane/i18n";
import { formatProgress } from "@/helpers/issue-progress";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// components
import { IssueActivityBlockComponent } from "./";

type Props = { activityId: string; ends: "top" | "bottom" | undefined };

export const IssueProgressActivity = observer(function IssueProgressActivity({ activityId, ends }: Props) {
  const {
    activity: { getActivityById },
  } = useIssueDetail();
  const { currentLocale } = useTranslation();
  const activity = getActivityById(activityId);

  if (!activity) return null;
  return (
    <IssueActivityBlockComponent
      icon={<TrendUpOutline className="size-3.5 text-secondary" aria-hidden="true" />}
      activityId={activityId}
      ends={ends}
    >
      {localText("changed the progress from {from} to {to}.", {
        from: formatProgress(Number(activity.old_value ?? 0), currentLocale),
        to: formatProgress(Number(activity.new_value ?? 0), currentLocale),
      })}
    </IssueActivityBlockComponent>
  );
});
