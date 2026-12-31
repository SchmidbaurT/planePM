/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { localText } from "@plane/i18n";
import { EIssuesStoreType } from "@plane/types";
import type { THomeWidgetProps } from "@plane/types";
import { sortBy } from "lodash-es";
import { toLocalISODate } from "@/helpers/deadline";
import { getExternalDue } from "@/helpers/external-work";
import { getMonday } from "@/helpers/phase-view";
import { addDays } from "@/helpers/work-calendar";
import { useOpenExternalIssues } from "@/hooks/use-open-external-issues";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
import { useIssueActions } from "@/hooks/use-overview-issue-actions";
import { CountTabs, NothingToDo, PlanningWidget } from "./frame";
import { HomeIssueRow } from "./issue-row";

const SHOWN = 6;
const EMPTY = {
  overdue: "No external work is overdue.",
  this_week: "No external work is due this week.",
  all: "No work is with a supplier at the moment.",
};
type TSection = keyof typeof EMPTY;

/** What suppliers still have to do, from all projects. Overdue is what is late or should have come back. */
export const ExternalWorkWidget = observer(function ExternalWorkWidget({ workspaceSlug }: THomeWidgetProps) {
  const [section, setSection] = useState<TSection>("overdue");
  const [isLong, setIsLong] = useState(false);
  const { issues, isLoaded, error } = useOpenExternalIssues(workspaceSlug);
  const actions = useIssueActions(workspaceSlug);
  const today = toLocalISODate(new Date());
  const weekEnd = addDays(getMonday(today), 6);
  const sorted = sortBy(issues, (issue) => getExternalDue(issue) ?? "9999");
  const lists = {
    overdue: sorted.filter((issue) => (getExternalDue(issue) ?? today) < today),
    this_week: sorted.filter((issue) => {
      const due = getExternalDue(issue);
      return !!due && due >= today && due <= weekEnd;
    }),
    all: sorted,
  };
  const shown = lists[section];
  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROJECT}>
      <PlanningWidget title={localText("External work")} isLoading={!isLoaded} error={error}>
        <CountTabs
          counts={[
            { key: "overdue", label: localText("Overdue"), count: lists.overdue.length, isUrgent: true },
            { key: "this_week", label: localText("This week"), count: lists.this_week.length },
            { key: "all", label: localText("All open"), count: lists.all.length },
          ]}
          active={section}
          onChange={(key) => setSection(key as TSection)}
        />
        {shown.length === 0 && <NothingToDo>{localText(EMPTY[section])}</NothingToDo>}
        {(isLong ? shown : shown.slice(0, SHOWN)).map(({ id }) => (
          <HomeIssueRow key={id} workspaceSlug={workspaceSlug} issueId={id} actions={actions} isSupplierShown />
        ))}
        {!isLong && shown.length > SHOWN && (
          <button
            type="button"
            className="block w-full px-4 py-2 text-left text-12 text-accent-primary hover:underline"
            onClick={() => setIsLong(true)}
          >
            {localText("{count} more", { count: shown.length - SHOWN })}
          </button>
        )}
      </PlanningWidget>
    </IssuesStoreContext.Provider>
  );
});
