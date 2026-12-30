/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { localText, useTranslation } from "@plane/i18n";
import type { TPhase, TProjectPhase } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { planningInputClass } from "@/components/project/view-controls";
import type { TPhaseSummary } from "@/helpers/phase-plan";
import { useMember } from "@/hooks/store/use-member";
import type { TPhasePlanChange } from "./use-phase-plan";

type Props = {
  workspaceSlug: string;
  projectId: string;
  phase: TPhase;
  plan: TProjectPhase | undefined;
  summary: TPhaseSummary;
  onSave: (changes: TPhasePlanChange[]) => Promise<boolean>;
  onClose: () => void;
};

/** The agreed period of a phase and who is responsible for it. */
export const PhasePlanDialog = observer(function PhasePlanDialog(props: Props) {
  const { workspaceSlug, projectId, phase, plan, summary, onSave, onClose } = props;
  const { t } = useTranslation();
  const {
    project: { fetchProjectMembers, getProjectMemberIds },
    getUserDetails,
  } = useMember();
  useSWR(["milestone-members", workspaceSlug, projectId], () => fetchProjectMembers(workspaceSlug, projectId));
  const [start, setStart] = useState(plan?.start_date ?? "");
  const [end, setEnd] = useState(plan?.end_date ?? "");
  const [owner, setOwner] = useState(plan?.owner_id ?? "");
  const [isBusy, setIsBusy] = useState(false);
  const isInvalid = !!start && !!end && start > end;

  const submit = async () => {
    setIsBusy(true);
    const isSaved = await onSave([
      { phase_id: phase.id, start_date: start || null, end_date: end || null, owner_id: owner || null },
    ]);
    setIsBusy(false);
    if (isSaved) onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isBusy) onClose();
      }}
    >
      <DialogContent size="md">
        <DialogMain>
          <DialogHeader>
            <DialogTitle>{localText("Plan “{name}”", { name: phase.name })}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void submit();
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-13">
                  {localText("Agreed start")}
                  <input
                    type="date"
                    className={planningInputClass}
                    value={start}
                    onChange={(event) => setStart(event.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1 text-13">
                  {localText("Agreed end")}
                  <input
                    type="date"
                    className={planningInputClass}
                    min={start || undefined}
                    value={end}
                    onChange={(event) => setEnd(event.target.value)}
                  />
                </label>
              </div>
              {summary.start_date && summary.end_date && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-12 text-secondary">
                  <span>
                    {localText("Tasks: {from} – {to}", {
                      from: renderFormattedDate(summary.start_date) ?? "",
                      to: renderFormattedDate(summary.end_date) ?? "",
                    })}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    stretch="auto"
                    label={localText("Take over from the tasks")}
                    onClick={() => {
                      setStart(summary.start_date ?? "");
                      setEnd(summary.end_date ?? "");
                    }}
                  />
                </div>
              )}
              <label className="flex flex-col gap-1 text-13">
                {t("planning.milestone_owner")}
                <select className={planningInputClass} value={owner} onChange={(event) => setOwner(event.target.value)}>
                  <option value="">{localText("Nobody")}</option>
                  {(getProjectMemberIds(projectId, false) ?? []).map((id) => (
                    <option key={id} value={id}>
                      {getUserDetails(id)?.display_name ?? id}
                    </option>
                  ))}
                </select>
              </label>
              {isInvalid && (
                <p role="alert" className="text-13 text-danger-primary">
                  {localText("The end is before the start.")}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  variant="secondary"
                  size="md"
                  stretch="auto"
                  label={t("cancel")}
                  disabled={isBusy}
                  onClick={onClose}
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  stretch="auto"
                  label={t("save")}
                  disabled={isBusy || isInvalid}
                />
              </div>
            </form>
          </DialogBody>
        </DialogMain>
      </DialogContent>
    </Dialog>
  );
});
