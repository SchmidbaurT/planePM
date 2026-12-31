/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useSWRConfig } from "swr";
import { Timer } from "lucide-react";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText, useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import type { TTimelineRelation } from "@plane/types";
import { describeBuffer } from "@/helpers/deadline";
import { useSchedule } from "@/hooks/store/use-schedule";
import { useUserPermissions } from "@/hooks/store/user";
import { planningService } from "@/services/planning.service";

const MAX_DAYS = 250;

/** The working days between two work items. Changing them asks about the dates that follow, like any other change. */
export const RelationBuffer = observer(function RelationBuffer({
  workspaceSlug,
  relation,
}: {
  workspaceSlug: string;
  relation: TTimelineRelation;
}) {
  const { t } = useTranslation();
  const { change } = useSchedule();
  const { mutate } = useSWRConfig();
  const { allowPermissions } = useUserPermissions();
  const [draft, setDraft] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);
  const { id, buffer_days, source_id, source_project_id, target_project_id } = relation;
  const isEditable = [source_project_id, target_project_id].some((projectId) =>
    allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspaceSlug,
      projectId
    )
  );
  const text = describeBuffer(buffer_days);

  const save = async () => {
    const days = Number(draft);
    if (!draft || !Number.isInteger(days) || days < 0 || days > MAX_DAYS) return;
    if (days === buffer_days) return setDraft(undefined);
    setIsBusy(true);
    try {
      await planningService.saveBuffer(workspaceSlug, id, days);
      await mutate((key) => Array.isArray(key) && ["timeline-relations", "portfolio", "milestones"].includes(key[0]));
      setDraft(undefined);
      // Nothing about the first one changes, so only what no longer fits after it is moved
      if (days > buffer_days && source_project_id === target_project_id)
        await change(workspaceSlug, source_project_id, [{ id: source_id }]);
    } catch {
      setToast({
        type: "error",
        title: t("error"),
        message: localText("The change could not be saved. Please reload the page and try again."),
      });
    } finally {
      setIsBusy(false);
    }
  };

  if (draft !== undefined)
    return (
      // Not a form, as this is also used inside of links, where submitting one is prevented
      <div className="flex items-center gap-1.5 text-12">
        <label className="flex items-center gap-1.5">
          {localText("Buffer in working days")}
          <input
            type="number"
            min={0}
            max={MAX_DAYS}
            step={1}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened by a click on this very field
            autoFocus
            className="w-16 rounded-sm border border-subtle bg-surface-1 px-1.5 py-0.5"
            value={draft}
            disabled={isBusy}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              if (event.key === "Enter") void save();
              else setDraft(undefined);
            }}
          />
        </label>
        <button
          type="button"
          className="text-accent-primary hover:underline"
          disabled={isBusy}
          onClick={() => void save()}
        >
          {t("save")}
        </button>
      </div>
    );
  if (!isEditable) return text ? <span className="text-12 text-secondary">{text}</span> : null;
  return (
    <button
      type="button"
      className="flex items-center gap-1 rounded-sm border border-subtle px-1.5 py-0.5 text-12 whitespace-nowrap text-secondary hover:bg-layer-1"
      title={localText("So many working days have to pass between the two tasks, for paint to dry for example")}
      onClick={() => setDraft(String(buffer_days))}
    >
      <Timer size={12} />
      {text || localText("Buffer")}
    </button>
  );
});
