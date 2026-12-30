/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useEffect } from "react";
import { useParams } from "next/navigation";
// plane imports
import { EIssueLayoutTypes } from "@plane/types";
// components
import { LayoutErrorBoundary } from "@/components/common/layout-error-boundary";
import { CalendarLayoutLoader } from "@/components/ui/loader/layouts/calendar-layout-loader";
import { GanttLayoutLoader } from "@/components/ui/loader/layouts/gantt-layout-loader";
import { KanbanLayoutLoader } from "@/components/ui/loader/layouts/kanban-layout-loader";
import { ListLayoutLoader } from "@/components/ui/loader/layouts/list-layout-loader";
import { SpreadsheetLayoutLoader } from "@/components/ui/loader/layouts/spreadsheet-layout-loader";
// helpers
import { hasPendingIssueWrites, onIssueWrite } from "@/helpers/issue-writes";
// hooks
import { useIssues } from "@/hooks/store/use-issues";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import { useIssuesActions } from "@/hooks/use-issues-actions";
// local imports
import { IssueLayoutEmptyState } from "./empty-states";

/** Several changes in a row lead to one refresh. */
const REFRESH_DELAY = 300;
const REFRESH_RETRY = 1000;
const FOCUS_REFRESH_INTERVAL = 60 * 1000;

function ActiveLoader(props: { layout: EIssueLayoutTypes }) {
  const { layout } = props;
  switch (layout) {
    case EIssueLayoutTypes.LIST:
      return <ListLayoutLoader />;
    case EIssueLayoutTypes.KANBAN:
      return <KanbanLayoutLoader />;
    case EIssueLayoutTypes.SPREADSHEET:
      return <SpreadsheetLayoutLoader />;
    case EIssueLayoutTypes.CALENDAR:
      return <CalendarLayoutLoader />;
    case EIssueLayoutTypes.GANTT:
      return <GanttLayoutLoader />;
    default:
      return null;
  }
}

interface Props {
  children: string | React.ReactNode | React.ReactNode[];
  layout: EIssueLayoutTypes;
}

export const IssueLayoutHOC = observer(function IssueLayoutHOC(props: Props) {
  const { layout } = props;

  const storeType = useIssueStoreType();
  const { issues } = useIssues(storeType);
  const { fetchIssues } = useIssuesActions(storeType);
  const { workspaceSlug, viewId, profileViewId } = useParams();

  // Keeps the list up to date in the background: after a change and when the window gets the focus again.
  useEffect(() => {
    // drafts are not a list that others can change
    if (!("refreshIssues" in issues)) return;
    const id = (viewId ?? profileViewId)?.toString();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isStale = false;
    let lastRefresh = Date.now();

    const schedule = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), delay);
    };
    const refresh = async () => {
      if (!isStale || hasPendingIssueWrites()) return;
      isStale = false;
      try {
        if (await issues.refreshIssues((options) => fetchIssues("mutation", options, id))) {
          lastRefresh = Date.now();
          return;
        }
        schedule(REFRESH_RETRY);
      } catch {
        // Stopped by a new change, which schedules the next refresh, or offline. Then the next focus tries again.
      }
      isStale = true;
    };

    const handleChange = (event: Event) => {
      if ((event as CustomEvent<{ workspace: string }>).detail.workspace !== workspaceSlug) return;
      isStale = true;
      schedule(REFRESH_DELAY);
    };
    const handleFocus = () => {
      if (!isStale && Date.now() - lastRefresh < FOCUS_REFRESH_INTERVAL) return;
      isStale = true;
      schedule(0);
    };
    const stopWatchingWrites = onIssueWrite((phase) => {
      if (phase === "start") issues.cancelRefresh();
      else if (isStale) schedule(REFRESH_DELAY);
    });
    window.addEventListener("plane:issues-changed", handleChange);
    window.addEventListener("focus", handleFocus);
    return () => {
      clearTimeout(timer);
      stopWatchingWrites();
      window.removeEventListener("plane:issues-changed", handleChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [issues, fetchIssues, workspaceSlug, viewId, profileViewId]);

  const issueCount = issues.getGroupIssueCount(undefined, undefined, false);

  if (issues?.getIssueLoader() === "init-loader" || issueCount === undefined) {
    return <ActiveLoader layout={layout} />;
  }

  if (
    issues.getGroupIssueCount(undefined, undefined, false) === 0 &&
    layout !== EIssueLayoutTypes.CALENDAR &&
    layout !== EIssueLayoutTypes.GANTT
  ) {
    return <IssueLayoutEmptyState storeType={storeType} />;
  }

  return <LayoutErrorBoundary key={layout}>{props.children}</LayoutErrorBoundary>;
});
