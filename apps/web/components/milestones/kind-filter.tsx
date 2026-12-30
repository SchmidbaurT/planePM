/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { localText, useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import type { TMilestoneKind } from "@plane/types";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import { getKindLabel, MILESTONE_KINDS } from "@/helpers/deadline";
import { useProjectOverviewPreferences } from "@/hooks/use-project-overview-preferences";

/** Which milestones a person wants to see in the timelines. Kept with the settings of the project overview. */
export function useShownMilestones(workspaceSlug: string) {
  const { preferences, save, isLoading } = useProjectOverviewPreferences(workspaceSlug);
  const kinds = preferences.milestone_kinds ?? MILESTONE_KINDS;
  return {
    kinds,
    isLoading,
    isShown: ({ kind }: { kind: TMilestoneKind }) => kinds.includes(kind),
    setKinds: (next: TMilestoneKind[]) => save({ milestone_kinds: next }),
  };
}

export function MilestoneKindFilter({ workspaceSlug }: { workspaceSlug: string }) {
  const { t } = useTranslation();
  const { kinds, setKinds, isLoading } = useShownMilestones(workspaceSlug);
  const [isSaving, setIsSaving] = useState(false);
  const change = async (next: TMilestoneKind[]) => {
    setIsSaving(true);
    await setKinds(next).catch(() => setToast({ type: "error", title: t("error"), message: t("planning.error") }));
    setIsSaving(false);
  };
  const isAll = kinds.length === MILESTONE_KINDS.length;
  return (
    <details className="relative text-12">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-sm border border-subtle px-2 py-1 text-primary">
        {t("planning.milestones")}
        {!isAll && <span className="text-tertiary">{kinds.length || localText("hidden")}</span>}
        <ChevronDown size={12} />
      </summary>
      <fieldset
        disabled={isSaving || isLoading}
        className="absolute top-full left-0 z-30 mt-1 w-56 rounded-md border border-subtle bg-surface-1 p-2 text-13 shadow-raised-200"
      >
        <label className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 font-medium hover:bg-layer-1">
          <input
            type="checkbox"
            checked={kinds.length > 0}
            onChange={(event) => void change(event.target.checked ? MILESTONE_KINDS : [])}
          />
          {localText("Show milestones")}
        </label>
        {MILESTONE_KINDS.map((kind) => (
          <label
            key={kind}
            className="flex cursor-pointer items-center gap-2 rounded-sm py-1.5 pr-2 pl-6 hover:bg-layer-1"
          >
            <input
              type="checkbox"
              checked={kinds.includes(kind)}
              onChange={(event) =>
                void change(event.target.checked ? [...kinds, kind] : kinds.filter((value) => value !== kind))
              }
            />
            <MilestoneKindIcon kind={kind} size={13} className="text-tertiary" />
            {getKindLabel(kind)}
          </label>
        ))}
      </fieldset>
    </details>
  );
}
