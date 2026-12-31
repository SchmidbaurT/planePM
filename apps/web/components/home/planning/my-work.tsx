/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText, useTranslation } from "@plane/i18n";
import { EIssuesStoreType } from "@plane/types";
import type { THomeWidgetProps, TIssue } from "@plane/types";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUser, useUserPermissions } from "@/hooks/store/user";
import { useAssignedIssues } from "@/hooks/use-all-issues";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
import { useIssueActions } from "@/hooks/use-overview-issue-actions";
import { milestoneService } from "@/services/project/milestone.service";
import { CountTabs, NothingToDo, PlanningWidget } from "./frame";
import { HomeIssueRow } from "./issue-row";

const SHOWN = 6;
const SECTIONS = ["today", "week", "blocked"] as const;
const EMPTY = {
  today: "Nothing is due today and nothing is overdue.",
  week: "Nothing else is due this week.",
  blocked: "None of your tasks is blocked.",
};

export const MyWorkWidget = observer(function MyWorkWidget({ workspaceSlug }: THomeWidgetProps) {
  const { data: user } = useUser();
  const { allowPermissions } = useUserPermissions();
  // Guests have no tasks of their own
  const isMember = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.WORKSPACE,
    workspaceSlug
  );
  return user && isMember ? <MyWork workspaceSlug={workspaceSlug} userId={user.id} /> : null;
});

const MyWork = observer(function MyWork({ workspaceSlug, userId }: THomeWidgetProps & { userId: string }) {
  const { t } = useTranslation();
  const [section, setSection] = useState<(typeof SECTIONS)[number]>("today");
  // The same numbers as on the page of the person
  const { data, error, mutate } = useSWR(["work-plan", workspaceSlug, userId, userId, {}], () =>
    milestoneService.workPlan(workspaceSlug, userId, {})
  );
  const { error: issueError } = useAssignedIssues(workspaceSlug, userId);
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getStateById } = useProjectState();
  const actions = useIssueActions(workspaceSlug);
  const update = async (issueId: string, changes: Partial<TIssue>) => {
    await actions.update(issueId, changes);
    await mutate();
  };
  const labels = { today: "planning.today_work", week: "planning.week_work", blocked: "planning.blocked_work" };
  const shown = (data?.sections[section].items ?? [])
    .filter(({ id }) => {
      const group = getStateById(getIssueById(id)?.state_id)?.group;
      return group !== "completed" && group !== "cancelled";
    })
    .slice(0, SHOWN);
  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROJECT}>
      <PlanningWidget
        title={localText("My tasks")}
        href={`/${workspaceSlug}/profile/${userId}/`}
        isLoading={!data}
        error={error ?? issueError}
      >
        {data && (
          <>
            <CountTabs
              counts={SECTIONS.map((key) => ({
                key,
                label: t(labels[key]),
                count: data.sections[key].count,
                isUrgent: key !== "week",
              }))}
              active={section}
              onChange={(key) => setSection(SECTIONS.find((value) => value === key) ?? "today")}
            />
            {shown.length === 0 ? (
              <NothingToDo>{localText(EMPTY[section])}</NothingToDo>
            ) : (
              shown.map(({ id }) => (
                <HomeIssueRow key={id} workspaceSlug={workspaceSlug} issueId={id} actions={{ ...actions, update }} />
              ))
            )}
          </>
        )}
      </PlanningWidget>
    </IssuesStoreContext.Provider>
  );
});
