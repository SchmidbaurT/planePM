/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId } from "react";
import useSWR from "swr";
import { setToast } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import type { TDateChangeMode } from "@plane/types";
import { SettingsBoxedControlItem } from "@/components/settings/boxed-control-item";
import { planningService } from "@/services/planning.service";

/** What happens to dependent work items when dates change. */
export function DateChangeSetting({ workspaceSlug, projectId }: { workspaceSlug: string; projectId: string }) {
  const { t } = useTranslation();
  const id = useId();
  const { data, mutate } = useSWR(["planning-settings", workspaceSlug, projectId], () =>
    planningService.settings(workspaceSlug, projectId)
  );
  const options: { value: TDateChangeMode; label: string }[] = [
    { value: "ask", label: localText("Show what follows and ask") },
    { value: "move", label: localText("Move dependent tasks at once") },
    { value: "warn", label: localText("Only warn") },
  ];
  const save = async (date_change: TDateChangeMode) => {
    try {
      await mutate(planningService.saveSettings(workspaceSlug, projectId, { date_change }), {
        optimisticData: { date_change },
        rollbackOnError: true,
        revalidate: false,
      });
    } catch {
      setToast({
        type: "error",
        title: t("error"),
        message: localText("The change could not be saved. Please reload the page and try again."),
      });
    }
  };
  return (
    <div className="mt-10">
      <SettingsBoxedControlItem
        title={<span id={id}>{localText("When dates change")}</span>}
        description={localText(
          "What happens to tasks that start after another one. They are only moved to later dates, never to earlier ones. The delivery date always stays."
        )}
        control={
          <select
            className="rounded-md border border-subtle bg-surface-1 px-2 py-1.5 text-13"
            aria-labelledby={id}
            value={data?.date_change ?? "ask"}
            disabled={!data}
            onChange={(event) => void save(event.target.value as TDateChangeMode)}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        }
      />
    </div>
  );
}
