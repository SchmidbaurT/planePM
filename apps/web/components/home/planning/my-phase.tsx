/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Link } from "react-router";
import { setToast } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import { EIssuesStoreType } from "@plane/types";
import type { THomeWidgetProps } from "@plane/types";
import { toLocalISODate } from "@/helpers/deadline";
import { isInPeriod, sortByDue } from "@/helpers/phase-view";
import type { TPeriod } from "@/helpers/phase-view";
import { useHome } from "@/hooks/store/use-home";
import { usePhase } from "@/hooks/store/use-phase";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
import { useOpenPhaseIssues } from "@/hooks/use-open-phase-issues";
import { useIssueActions } from "@/hooks/use-overview-issue-actions";
import { CountTabs, NothingToDo, PlanningWidget } from "./frame";
import { HomeIssueRow } from "./issue-row";

const SHOWN = 6;

/** What is to do in the phase someone works in. Which one that is, is kept with the settings of the home page. */
export const MyPhaseWidget = observer(function MyPhaseWidget({ workspaceSlug }: THomeWidgetProps) {
  const { t } = useTranslation();
  const { widgetsMap, configureWidget } = useHome();
  const { activePhases } = usePhase();
  const phase = activePhases.find(({ id }) => id === widgetsMap["my_phase"]?.config?.phase_id);
  if (activePhases.length === 0) return null;
  const choose = (id: string) =>
    configureWidget(workspaceSlug, "my_phase", { phase_id: id || null }).catch(() =>
      setToast({ type: "error", title: t("error"), message: t("planning.error") })
    );
  const select = (
    <select
      className="max-w-44 rounded-sm border border-subtle bg-surface-1 px-1.5 py-1 text-12"
      aria-label={localText("My phase")}
      value={phase?.id ?? ""}
      onChange={(event) => void choose(event.target.value)}
    >
      <option value="">{localText("Choose a phase")}</option>
      {activePhases.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
  if (!phase)
    return (
      <PlanningWidget title={localText("My phase")} isLoading={false} action={select}>
        <NothingToDo>
          {localText("Choose the phase you work in, and its open tasks from all projects are shown here.")}
        </NothingToDo>
      </PlanningWidget>
    );
  return <PhaseTasks key={phase.id} workspaceSlug={workspaceSlug} phaseId={phase.id} select={select} />;
});

const PhaseTasks = observer(function PhaseTasks({
  workspaceSlug,
  phaseId,
  select,
}: THomeWidgetProps & { phaseId: string; select: React.ReactNode }) {
  const [period, setPeriod] = useState<TPeriod>("this_week");
  const { single, isLoaded, error } = useOpenPhaseIssues(workspaceSlug, phaseId);
  const actions = useIssueActions(workspaceSlug);
  const today = toLocalISODate(new Date());
  const getOf = (value: TPeriod) => sortByDue(single.filter((issue) => isInPeriod(issue, value, today)));
  const shown = getOf(period);
  const href = `/${workspaceSlug}/phases/${phaseId}`;
  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROJECT}>
      <PlanningWidget title={localText("My phase")} href={href} isLoading={!isLoaded} error={error} action={select}>
        <CountTabs
          counts={[
            { key: "overdue", label: localText("Overdue"), count: getOf("overdue").length, isUrgent: true },
            { key: "this_week", label: localText("This week"), count: getOf("this_week").length },
            { key: "all", label: localText("All open"), count: single.length },
          ]}
          active={period}
          onChange={(key) => setPeriod(key as TPeriod)}
        />
        {shown.length === 0 && <NothingToDo>{localText("There is nothing to do here.")}</NothingToDo>}
        {shown.slice(0, SHOWN).map(({ id }) => (
          <HomeIssueRow key={id} workspaceSlug={workspaceSlug} issueId={id} actions={actions} isPhaseShown={false} />
        ))}
        {shown.length > SHOWN && (
          <Link
            to={`${href}${period === "all" ? "" : `?period=${period}`}`}
            className="block px-4 py-2 text-12 text-accent-primary hover:underline"
          >
            {localText("{count} more", { count: shown.length - SHOWN })}
          </Link>
        )}
      </PlanningWidget>
    </IssuesStoreContext.Provider>
  );
});
