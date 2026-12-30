/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import useSWR from "swr";
import { setToast } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import type { TProjectPhase } from "@plane/types";
import { phaseService } from "@/services/phase.service";

export type TPhasePlanChange = Pick<TProjectPhase, "phase_id"> & Partial<TProjectPhase>;

const EMPTY: TProjectPhase = { phase_id: "", start_date: null, end_date: null, owner_id: null, is_needed: true };

/** What the project has agreed for its phases, and how to change it. */
export const usePhasePlan = (workspaceSlug: string, projectId: string) => {
  const { t } = useTranslation();
  const { data, error, mutate } = useSWR(["phase-plan", workspaceSlug, projectId], () =>
    phaseService.plan(workspaceSlug, projectId)
  );
  const plans = Object.fromEntries((data ?? []).map((plan) => [plan.phase_id, plan]));

  const save = async (changes: TPhasePlanChange[]) => {
    const next = { ...plans };
    for (const change of changes) next[change.phase_id] = { ...EMPTY, ...next[change.phase_id], ...change };
    try {
      await mutate(phaseService.savePlan(workspaceSlug, projectId, changes), {
        optimisticData: Object.values(next),
        rollbackOnError: true,
        revalidate: false,
      });
      return true;
    } catch {
      setToast({
        type: "error",
        title: t("error"),
        message: localText("The change could not be saved. Please reload the page and try again."),
      });
      return false;
    }
  };
  return { plans, isLoaded: !!data, error, save };
};
