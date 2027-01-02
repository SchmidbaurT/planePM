/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Truck } from "lucide-react";
import { localText } from "@plane/i18n";
import { renderFormattedDate } from "@plane/utils";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// components
import { IssueActivityBlockComponent } from "./";

type Props = { activityId: string; ends: "top" | "bottom" | undefined };

const describe = (field: string | undefined, value: string) => {
  switch (field) {
    case "execution":
      return value === "external"
        ? localText("gave the work to a supplier.")
        : localText("took the work back in-house.");
    case "supplier":
      return value ? localText("set the supplier to {name}.", { name: value }) : localText("removed the supplier.");
    case "order_number":
      return value
        ? localText("set the order number to {name}.", { name: value })
        : localText("removed the order number.");
    case "sent_on":
      return value
        ? localText("set the day of sending to {date}.", { date: renderFormattedDate(value) ?? "" })
        : localText("removed the day of sending.");
    default:
      return value
        ? localText("expects it back on {date}.", { date: renderFormattedDate(value) ?? "" })
        : localText("removed the day it is expected back.");
  }
};

export const IssueExecutionActivity = observer(function IssueExecutionActivity({ activityId, ends }: Props) {
  const {
    activity: { getActivityById },
  } = useIssueDetail();
  const activity = getActivityById(activityId);

  if (!activity) return null;
  return (
    <IssueActivityBlockComponent
      icon={<Truck className="size-3.5 text-secondary" aria-hidden="true" />}
      activityId={activityId}
      ends={ends}
    >
      {describe(activity.field, activity.new_value ?? "")}
    </IssueActivityBlockComponent>
  );
});
