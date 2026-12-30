/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, autorun, makeObservable, observable } from "mobx";
import type { RootStore } from "@/store/root.store";
import { BaseTimeLineStore } from "./base-timeline.store";
import type { IBaseTimelineStore } from "./base-timeline.store";

/** The bar of a phase, from the first to the last day of its work items */
export type TPhaseBar = { id: string; name: string; start_date: string | null; target_date: string | null };

export interface IPlanTimeLineStore extends IBaseTimelineStore {
  setRows: (rowIds: string[], bars: TPhaseBar[]) => void;
}

/** The timeline of the project plan: bars of phases, and of work items read from the store like everywhere else. */
export class PlanTimeLineStore extends BaseTimeLineStore implements IPlanTimeLineStore {
  bars: Record<string, TPhaseBar> = {};

  constructor(rootStore: RootStore) {
    super(rootStore);
    makeObservable(this, { bars: observable.ref, setRows: action.bound });
    autorun(() => {
      const { getIssueById } = this.rootStore.issue.issues;
      this.updateBlocks((id) => {
        const bar = this.bars[id];
        return bar ? { ...bar, sort_order: null } : getIssueById(id);
      });
    });
  }

  setRows(rowIds: string[], bars: TPhaseBar[]) {
    this.bars = Object.fromEntries(bars.map((bar) => [bar.id, bar]));
    this.setBlockIds(rowIds);
  }
}
