/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable, runInAction } from "mobx";
import { dismissToast, setToast, UNDO_TIMEOUT } from "@plane/blocks/toast";
import { localText } from "@plane/i18n";
import type { TDateUpdate, TScheduleItem, TScheduleRequest, TScheduleResult } from "@plane/types";
import { describeUsedBuffer } from "@/helpers/deadline";
import { describeConflict } from "@/helpers/timeline-dependencies";
import { IssueService } from "@/services/issue";
import type { RootStore } from "./root.store";

export type TScheduleDecision = "all" | "none" | "cancel";

export type TScheduleQuestion = {
  workspaceSlug: string;
  preview: TScheduleResult;
  /** False when nothing but what follows is to be moved, because a conflict is being solved */
  isOwnChange: boolean;
  /** How many work items the person has given new dates */
  count: number;
  /** Someone else changed the plan while the question was open, the numbers are new */
  isUpdated: boolean;
  isBusy: boolean;
  decide: (decision: TScheduleDecision) => void;
};

type TError = { code?: string; preview?: TScheduleResult | null } | undefined;

const toDates = ({ id, start_date, target_date }: TScheduleItem): TDateUpdate => ({ id, start_date, target_date });

/**
 * Every change of dates goes through here, whichever view it comes from. The server says what follows from
 * it, and the person decides about it before anything is saved.
 */
export class ScheduleStore {
  question: TScheduleQuestion | undefined = undefined;
  private issueService = new IssueService();

  constructor(private rootStore: RootStore) {
    makeObservable(this, {
      question: observable.ref,
      change: action,
    });
  }

  change = async (
    workspaceSlug: string,
    projectId: string,
    updates: TDateUpdate[],
    /** Several were picked by hand: what was changed is reported in any case, and can be undone */
    isSelection = false
  ): Promise<"saved" | "cancelled"> => {
    const send = (request: Omit<TScheduleRequest, "updates">) =>
      this.issueService.changeDates(workspaceSlug, projectId, { updates, ...request });
    const isOwnChange = updates.some((update) => "start_date" in update || "target_date" in update);

    let result = await send({ followers: "ask" });
    let decision: TScheduleDecision | undefined;
    let isUpdated = false;
    try {
      while (!result.saved) {
        // oxlint-disable-next-line no-await-in-loop -- asks again as long as the plan keeps changing
        decision = await this.ask({ workspaceSlug, preview: result, isOwnChange, count: updates.length, isUpdated });
        if (decision === "cancel") return "cancelled";
        try {
          // oxlint-disable-next-line no-await-in-loop
          result = await send(
            decision === "all" ? { followers: "all", expected: result.changes.map(toDates) } : { followers: "none" }
          );
          isUpdated = !result.saved;
        } catch (error) {
          const { code, preview } = (error as TError) ?? {};
          if (code !== "SCHEDULE_CHANGED" || !preview) throw error;
          result = preview;
          isUpdated = true;
        }
      }
    } finally {
      runInAction(() => {
        this.question = undefined;
      });
    }
    this.apply(workspaceSlug, projectId, result.items ?? []);
    if (isSelection) this.reportSelection(workspaceSlug, projectId, result, updates.length);
    else this.report(workspaceSlug, projectId, result, updates, decision, isOwnChange);
    return "saved";
  };

  private ask = (question: Omit<TScheduleQuestion, "isBusy" | "decide">) =>
    new Promise<TScheduleDecision>((resolve) => {
      runInAction(() => {
        this.question = {
          ...question,
          isBusy: false,
          decide: (decision) => {
            if (!this.question || this.question.isBusy) return;
            runInAction(() => {
              this.question = this.question && { ...this.question, isBusy: true };
            });
            resolve(decision);
          },
        };
      });
    });

  /** The server only returns dates, everything else about the work items stays as it is. */
  private apply = (workspaceSlug: string, projectId: string, items: TScheduleItem[]) => {
    const { updateIssue, getIssueById, refreshProgress } = this.rootStore.issue.issues;
    runInAction(() => {
      items.forEach(({ id, start_date, target_date }) => updateIssue(id, { start_date, target_date }));
    });
    refreshProgress(
      workspaceSlug,
      projectId,
      items.map(({ id }) => getIssueById(id)?.parent_id)
    );
  };

  private reportSelection = (workspaceSlug: string, projectId: string, result: TScheduleResult, count: number) => {
    const { changes, conflicts, deliveries, buffers, items = [] } = result;
    const warnings = [
      ...deliveries.map(({ name, days }) =>
        localText("The end is now {count} days after “{name}”.", { count: days, name })
      ),
      ...buffers.filter(({ name }) => !deliveries.some((delivery) => delivery.name === name)).map(describeUsedBuffer),
      conflicts.length > 0 &&
        (conflicts.length === 1
          ? localText("One dependency no longer fits.")
          : localText("{count} dependencies no longer fit.", { count: conflicts.length })),
    ].filter(Boolean);
    const followed =
      changes.length > 0 &&
      (changes.length === 1
        ? localText("One dependent task moved as well")
        : localText("{count} dependent tasks moved as well", { count: changes.length })) + ".";
    const toast = setToast({
      type: warnings.length > 0 ? "warning" : "success",
      title: count === 1 ? localText("One task has new dates") : localText("{count} tasks have new dates", { count }),
      message: [followed, ...warnings].filter(Boolean).join(" "),
      actionItems: [
        {
          label: localText("Undo"),
          onClick: () => {
            dismissToast(toast);
            void this.undo(workspaceSlug, projectId, items);
          },
        },
      ],
      timeout: UNDO_TIMEOUT,
    });
  };

  private report = (
    workspaceSlug: string,
    projectId: string,
    result: TScheduleResult,
    updates: TDateUpdate[],
    decision: TScheduleDecision | undefined,
    isOwnChange: boolean
  ) => {
    const moved = result.items ?? [];
    const count = result.changes.length;
    if (count > 0) {
      const deliveries = decision
        ? []
        : result.deliveries.map(({ name, days }) =>
            localText("The end is now {count} days after “{name}”.", { count: days, name })
          );
      const buffers = decision
        ? []
        : result.buffers
            .filter(({ name }) => !result.deliveries.some((delivery) => delivery.name === name))
            .map(describeUsedBuffer);
      setToast({
        type: deliveries.length > 0 ? "warning" : "success",
        title:
          count === 1
            ? localText("One dependent task moved as well")
            : localText("{count} dependent tasks moved as well", { count }),
        message: [...deliveries, ...buffers].join(" "),
        actionItems: [{ label: localText("Undo"), onClick: () => void this.undo(workspaceSlug, projectId, moved) }],
        timeout: UNDO_TIMEOUT,
      });
      return;
    }
    // Whoever chose to move only this one has already seen what does not fit
    if (decision) return;
    if (result.is_circular) {
      setToast({
        type: "warning",
        title: localText("The dependencies go round in a circle"),
        message: localText("The tasks after this one were not moved."),
      });
      return;
    }
    const conflicts = result.conflicts.filter(({ source_id, target_id }) =>
      updates.some(({ id }) => id === source_id || id === target_id)
    );
    if (conflicts.length === 0) {
      // Late is said by the milestone itself, the buffer is easily overlooked
      const buffer = result.deliveries.length === 0 && result.buffers.at(0);
      if (buffer) setToast({ type: "info", title: localText("Buffer used"), message: describeUsedBuffer(buffer) });
      return;
    }
    setToast({
      type: "warning",
      title: localText("Date conflict"),
      message: [
        describeConflict(conflicts[0], conflicts[0].target_name ?? localText("a work item in another project")),
        conflicts.length > 1 && localText("There are more in the overview of the dependencies."),
        !isOwnChange && localText("Tasks in progress and tasks in other projects are not moved."),
      ]
        .filter(Boolean)
        .join(" "),
    });
  };

  private undo = async (workspaceSlug: string, projectId: string, items: TScheduleItem[]) => {
    try {
      const result = await this.issueService.changeDates(workspaceSlug, projectId, {
        updates: items.map((item) => ({
          id: item.id,
          start_date: item.old_start_date,
          target_date: item.old_target_date,
        })),
        current: items.map(toDates),
        followers: "none",
      });
      this.apply(workspaceSlug, projectId, result.items ?? []);
      setToast({ type: "success", title: localText("The dates are back to what they were") });
    } catch (error) {
      setToast({
        type: "error",
        title: localText("Not undone"),
        message:
          (error as TError)?.code === "SCHEDULE_CHANGED"
            ? localText("The dates have been changed again in the meantime.")
            : localText("The change could not be saved. Please reload the page and try again."),
      });
    }
  };
}
