/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { X } from "lucide-react";
import { dismissToast, setToast, UNDO_TIMEOUT } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import type { TBulkChangeRequest, TBulkChangeResult, TIssue } from "@plane/types";
import { PrioritySelect } from "@/components/dropdowns/priority/priority-select";
import { StateSelect } from "@/components/dropdowns/state/state-select";
import { PhaseSelect } from "@/components/phases/phase-select";
import { describeRefusal } from "@/helpers/bulk-change";
import { getResourceConflict } from "@/helpers/planning";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useMultipleSelectStore } from "@/hooks/store/use-multiple-select-store";
import { usePhase } from "@/hooks/store/use-phase";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useIssuesStore } from "@/hooks/use-issue-layout-store";
import type { TSelectionHelper } from "@/hooks/use-multiple-select";
import type { IBaseIssuesStore } from "@/store/issue/helpers/base-issues.store";
import { BULK_BUTTON } from "./action-popover";
import { AssigneeAction } from "./assignee-action";
import { DateAction } from "./date-action";

type Props = {
  className?: string;
  selectionHelpers: TSelectionHelper;
};

/** Appears below a list as soon as something is selected. Each choice is saved at once and can be undone. */
export const IssueBulkOperationsRoot = observer(function IssueBulkOperationsRoot({ selectionHelpers }: Props) {
  const { workspaceSlug, projectId } = useParams();
  const { t } = useTranslation();
  const { selectedEntityIds } = useMultipleSelectStore();
  const store = useIssuesStore();
  // All lists with a selection are built on this one, see useBulkOperationStatus()
  const issues = store.issues as IBaseIssuesStore;
  const { activePhases } = usePhase();
  const { getStateById } = useProjectState();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const [isBusy, setIsBusy] = useState(false);

  // A work item with two people is shown in the groups of both
  const selected = [...new Set(selectedEntityIds)]
    .map((id) => getIssueById(id))
    .filter((issue): issue is TIssue => !!issue);
  if (selectionHelpers.isSelectionDisabled || selected.length === 0 || !workspaceSlug || !projectId) return null;
  const workspace = workspaceSlug.toString();
  const project = projectId.toString();
  const count = selected.length;

  const undo = async ({ items }: TBulkChangeResult) => {
    try {
      await issues.changeSelected(workspace, project, {
        updates: items.map(({ id, old }) => ({ id, ...old })),
        current: items.map(({ old: _old, ...values }) => values),
      });
      setToast({ type: "success", title: localText("Everything is back to what it was") });
    } catch (error) {
      setToast({ type: "error", title: localText("Not undone"), message: describeRefusal(error) });
    }
  };

  const run = async (action: () => Promise<void>) => {
    setIsBusy(true);
    try {
      await action();
    } finally {
      setIsBusy(false);
    }
  };

  const change = (values: Omit<TBulkChangeRequest["updates"][number], "id">) =>
    run(async () => {
      try {
        const result = await issues.changeSelected(workspace, project, {
          updates: selected.map(({ id }) => ({ id, ...values })),
        });
        const picked = new Set(selected.map(({ id }) => id));
        const changed = result.items.filter(({ id }) => picked.has(id)).length;
        const others = result.items.length - changed;
        if (result.items.length === 0) {
          setToast({ type: "info", title: localText("Nothing to change, it was like that already") });
          return;
        }
        const toast = setToast({
          type: "success",
          title: changed === 1 ? localText("One task changed") : localText("{count} tasks changed", { count: changed }),
          message: [
            others > 0 &&
              ("phase_id" in values
                ? localText("Subtasks without a phase took it over: {count}.", { count: others })
                : localText("No longer blocked because of it: {count}.", { count: others })),
          ]
            .filter(Boolean)
            .join(" "),
          ...(result.can_undo && {
            actionItems: [
              {
                label: localText("Undo"),
                onClick: () => {
                  dismissToast(toast);
                  void undo(result);
                },
              },
            ],
            timeout: UNDO_TIMEOUT,
          }),
        });
      } catch (error) {
        setToast({ type: "error", title: localText("Not changed"), message: describeRefusal(error) });
      }
    });

  const changeDates = (updates: { id: string; start_date?: string; target_date?: string }[]) =>
    run(async () => {
      try {
        await issues.updateIssueDates(workspace, updates, project, true);
      } catch (error) {
        setToast({
          type: "error",
          title: localText("Not changed"),
          message: getResourceConflict(error) ? t("planning.conflict") : describeRefusal(error),
        });
      }
    });

  const isClosed = (issue: TIssue) => ["completed", "cancelled"].includes(getStateById(issue.state_id)?.group ?? "");

  return (
    <section
      aria-label={localText("Change the selected tasks")}
      aria-busy={isBusy}
      className="z-[11] flex flex-shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-subtle bg-surface-1 px-page-x py-2"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="grid size-7 place-items-center rounded-sm text-secondary hover:bg-layer-1"
          aria-label={localText("Clear the selection")}
          title={localText("Clear the selection")}
          onClick={selectionHelpers.handleClearSelection}
        >
          <X size={16} />
        </button>
        <span role="status" className="text-13 font-medium whitespace-nowrap">
          {localText("{count} selected", { count })}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StateSelect
          projectId={project}
          value={null}
          onChange={(state_id) => void change({ state_id })}
          variant="pill-md"
          className={BULK_BUTTON}
          disabled={isBusy}
        />
        {activePhases.length > 0 && (
          <PhaseSelect
            value={undefined}
            onChange={(phase_id) => void change({ phase_id })}
            variant="pill-md"
            className={BULK_BUTTON}
            tooltip={false}
            disabled={isBusy}
          />
        )}
        <AssigneeAction
          // Starts afresh with every selection, so that nobody is assigned by mistake
          key={`people-${selected.map(({ id }) => id).join()}`}
          workspaceSlug={workspace}
          projectId={project}
          disabled={isBusy}
          onAdd={(add_assignee_ids) => void change({ add_assignee_ids })}
          onReplace={(assignee_ids) => void change({ assignee_ids })}
        />
        <DateAction
          issues={selected}
          isClosed={isClosed}
          disabled={isBusy}
          onChange={(updates) => void changeDates(updates)}
        />
        <PrioritySelect
          value={null}
          onChange={(priority) => void change({ priority })}
          variant="pill-md"
          className={BULK_BUTTON}
          disabled={isBusy}
        />
      </div>
    </section>
  );
});
