/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { sortBy } from "lodash-es";
import { action, computed, makeObservable, observable, runInAction } from "mobx";
import { computedFn } from "mobx-utils";
import type { TPhase } from "@plane/types";
import { phaseService } from "@/services/phase.service";

/** The phases of the open workspace. Every project uses the same ones, so a change shows everywhere at once. */
export class PhaseStore {
  phaseMap: Record<string, TPhase> = {};

  constructor() {
    makeObservable(this, {
      phaseMap: observable,
      phases: computed,
      activePhases: computed,
      fetchPhases: action,
    });
  }

  /** All of them in their order, switched off ones included */
  get phases(): TPhase[] {
    return sortBy(Object.values(this.phaseMap), "sort_order");
  }

  get activePhases(): TPhase[] {
    return this.phases.filter((phase) => phase.is_active);
  }

  getPhaseById = computedFn((phaseId: string | null | undefined): TPhase | undefined =>
    phaseId ? this.phaseMap[phaseId] : undefined
  );

  private setAll = (phases: TPhase[]) =>
    runInAction(() => {
      this.phaseMap = Object.fromEntries(phases.map((phase) => [phase.id, phase]));
    });

  private setOne = (phase: TPhase) =>
    runInAction(() => {
      this.phaseMap[phase.id] = phase;
    });

  fetchPhases = async (workspaceSlug: string) => this.setAll(await phaseService.list(workspaceSlug));

  createDefaultPhases = async (workspaceSlug: string) => this.setAll(await phaseService.createDefaults(workspaceSlug));

  createPhase = async (workspaceSlug: string, data: Partial<TPhase>) =>
    this.setOne(await phaseService.create(workspaceSlug, data));

  updatePhase = async (workspaceSlug: string, phaseId: string, data: Partial<TPhase>) =>
    this.setOne(await phaseService.update(workspaceSlug, phaseId, data));

  deletePhase = async (workspaceSlug: string, phaseId: string) => {
    await phaseService.remove(workspaceSlug, phaseId);
    runInAction(() => {
      delete this.phaseMap[phaseId];
    });
  };

  orderPhases = async (workspaceSlug: string, phaseIds: string[]) => {
    const before = this.phases;
    this.setAll(phaseIds.map((id, index) => ({ ...this.phaseMap[id], sort_order: index + 1 })));
    try {
      this.setAll(await phaseService.order(workspaceSlug, phaseIds));
    } catch (error) {
      this.setAll(before);
      throw error;
    }
  };
}
