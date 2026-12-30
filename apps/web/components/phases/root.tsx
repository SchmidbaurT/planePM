/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import type { TPhase } from "@plane/types";
import { SettingsHeading } from "@/components/settings/heading";
import { usePhase } from "@/hooks/store/use-phase";
import { PhaseForm } from "./phase-form";
import { PhaseItem } from "./phase-item";

type Props = { workspaceSlug: string; isEditable: boolean };

const NEW = "new";

export const PhasesRoot = observer(function PhasesRoot({ workspaceSlug, isEditable }: Props) {
  const { t } = useTranslation();
  const { phases, createDefaultPhases, createPhase, updatePhase, deletePhase, orderPhases } = usePhase();
  // The phase being edited, or NEW
  const [editing, setEditing] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<TPhase | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const attempt = async (action: () => Promise<void>) => {
    setIsBusy(true);
    try {
      await action();
      return true;
    } catch (error) {
      const code = (error as { response?: { data?: { code?: string } } })?.response?.data?.code;
      setToast({
        type: "error",
        title: t("error"),
        message:
          code === "PHASE_IN_USE"
            ? localText("There are tasks in this phase. Switch it off instead, the tasks keep it.")
            : localText("The change could not be saved. Please reload the page and try again."),
      });
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const reorder = (phaseId: string, target: number) => {
    const ids = phases.map((phase) => phase.id).filter((id) => id !== phaseId);
    ids.splice(target, 0, phaseId);
    void attempt(() => orderPhases(workspaceSlug, ids));
  };
  const drop = (phaseId: string, nextTo: string, edge: "top" | "bottom") => {
    const others = phases.map((phase) => phase.id).filter((id) => id !== phaseId);
    reorder(phaseId, others.indexOf(nextTo) + (edge === "bottom" ? 1 : 0));
  };

  return (
    <div className="flex w-full flex-col gap-y-6">
      <SettingsHeading
        title={t("planning.phases")}
        description={localText("The stages a project runs through. They apply to every project, in this order.")}
        control={
          isEditable && phases.length > 0 ? (
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              label={localText("Add phase")}
              onClick={() => setEditing(NEW)}
            />
          ) : undefined
        }
      />
      {phases.length === 0 && editing !== NEW && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-subtle p-5">
          <p className="text-body-xs-regular text-secondary">
            {isEditable
              ? localText(
                  "There are no phases yet. The standard phases run from project planning to shipping and can be changed afterwards."
                )
              : localText("There are no phases yet. An administrator can create them here.")}
          </p>
          {isEditable && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="md"
                stretch="auto"
                label={localText("Create standard phases")}
                loading={isBusy}
                onClick={() => void attempt(() => createDefaultPhases(workspaceSlug))}
              />
              <Button
                variant="secondary"
                size="md"
                stretch="auto"
                label={localText("Add phase")}
                onClick={() => setEditing(NEW)}
              />
            </div>
          )}
        </div>
      )}
      <div className="flex flex-col gap-2">
        {phases.map((phase, index) =>
          editing === phase.id ? (
            <PhaseForm
              key={phase.id}
              phase={phase}
              others={phases.filter((other) => other.id !== phase.id)}
              onCancel={() => setEditing(null)}
              onSubmit={async (values) => {
                if (await attempt(() => updatePhase(workspaceSlug, phase.id, values))) setEditing(null);
              }}
            />
          ) : (
            <PhaseItem
              key={phase.id}
              phase={phase}
              isFirst={index === 0}
              isLast={index === phases.length - 1}
              isEditable={isEditable}
              onEdit={() => setEditing(phase.id)}
              onToggle={() => void attempt(() => updatePhase(workspaceSlug, phase.id, { is_active: !phase.is_active }))}
              onDelete={() => setToDelete(phase)}
              onDrop={(phaseId, edge) => drop(phaseId, phase.id, edge)}
              onMove={(step) => reorder(phase.id, index + step)}
            />
          )
        )}
        {editing === NEW && (
          <PhaseForm
            others={phases}
            onCancel={() => setEditing(null)}
            onSubmit={async (values) => {
              if (await attempt(() => createPhase(workspaceSlug, values))) setEditing(null);
            }}
          />
        )}
      </div>
      <ConfirmDialog
        isOpen={!!toDelete}
        isSubmitting={isBusy}
        handleClose={() => setToDelete(null)}
        handleSubmit={async () => {
          if (toDelete) await attempt(() => deletePhase(workspaceSlug, toDelete.id));
          setToDelete(null);
        }}
        title={localText("Delete phase")}
        content={localText("Delete the phase “{name}”? This is only possible while no task belongs to it.", {
          name: toDelete?.name ?? "",
        })}
      />
    </div>
  );
});
