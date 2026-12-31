/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { FormEvent } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { ChevronDown, ChevronRight } from "lucide-react";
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
import type { TProjectProfileInput } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { planningInputClass } from "@/components/project/view-controls";
import { describeValue, getDetailLabel, getDetailsError, isRalNumber } from "@/helpers/project-details";
import { getKindLogo, isKindLogo } from "@/helpers/project-symbol";
import { useProject } from "@/hooks/store/use-project";
import { useProjectProfile } from "@/hooks/store/use-project-profile";
import { customerService } from "@/services/customer.service";
import { ProjectDetailFields } from "./detail-fields";

type Props = { workspaceSlug: string; projectId: string; isEditable: boolean; onClose: () => void };

/** Everything that is written at the head of a project, and who has changed it when. */
export const ProjectDetailsDialog = observer(function ProjectDetailsDialog(props: Props) {
  const { workspaceSlug, projectId, isEditable, onClose } = props;
  const { t } = useTranslation();
  const { getProfile, updateProfile } = useProjectProfile();
  const { projectMap, updateProject } = useProject();
  const profile = getProfile(projectId);
  const [values, setValues] = useState<TProjectProfileInput>(() => {
    const { project_id: _project, approved_at, approved_by_name: _name, ...rest } = profile;
    return { ...rest, is_approved: !!approved_at };
  });
  const [message, setMessage] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setIsSaving(true);
    setMessage(undefined);
    try {
      await updateProfile(workspaceSlug, projectId, values);
      const logo = getKindLogo(values.kind);
      if (logo && values.kind !== profile.kind && isKindLogo(projectMap[projectId]?.logo_props))
        // Only a picture, and not everyone who may change the details may change it
        await updateProject(workspaceSlug, projectId, { logo_props: logo }).catch(() => undefined);
      onClose();
    } catch (failure) {
      setMessage(getDetailsError(failure));
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isSaving) onClose();
      }}
    >
      <DialogContent size="lg">
        <DialogMain>
          <DialogHeader>
            <DialogTitle>{localText("Project details")}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <form className="space-y-4" onSubmit={(event) => void submit(event)}>
              <fieldset disabled={!isEditable || isSaving} className="space-y-4">
                <ProjectDetailFields workspaceSlug={workspaceSlug} values={values} onChange={setValues} />
                <div className="space-y-3 rounded-lg border border-subtle p-3">
                  <label className="flex items-start gap-2 text-13">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={!!values.is_approved}
                      onChange={(event) => setValues({ ...values, is_approved: event.target.checked })}
                    />
                    <span>
                      {localText("The customer has approved")}
                      <span className="block text-12 text-secondary">
                        {profile.approved_at && values.is_approved
                          ? localText("Entered on {date} by {name}", {
                              date: renderFormattedDate(profile.approved_at) ?? "",
                              name: profile.approved_by_name ?? localText("someone unknown"),
                            })
                          : localText("The date and your name are entered when you save.")}
                      </span>
                    </span>
                  </label>
                  {values.is_approved && (
                    <label className="flex flex-col gap-1 text-13">
                      {getDetailLabel("approval_note")}
                      <input
                        type="text"
                        className={planningInputClass}
                        maxLength={500}
                        value={values.approval_note ?? ""}
                        onChange={(event) => setValues({ ...values, approval_note: event.target.value })}
                      />
                    </label>
                  )}
                </div>
              </fieldset>
              <Changes workspaceSlug={workspaceSlug} projectId={projectId} />
              {message && (
                <p role="alert" className="text-13 text-danger-primary">
                  {message}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  stretch="auto"
                  label={isEditable ? t("cancel") : t("close")}
                  disabled={isSaving}
                  onClick={onClose}
                />
                {isEditable && (
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    stretch="auto"
                    label={t("save")}
                    disabled={isSaving || !isRalNumber(values.color_ral ?? "")}
                  />
                )}
              </div>
            </form>
          </DialogBody>
        </DialogMain>
      </DialogContent>
    </Dialog>
  );
});

function Changes({ workspaceSlug, projectId }: { workspaceSlug: string; projectId: string }) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const { data, error } = useSWR(isOpen ? ["project-changes", workspaceSlug, projectId] : null, () =>
    customerService.changes(workspaceSlug, projectId)
  );
  return (
    <section className="text-13">
      <button
        type="button"
        className="flex items-center gap-1 text-secondary hover:text-primary"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {t("planning.history")}
      </button>
      {isOpen && (
        <div className="mt-2 max-h-48 overflow-y-auto border-l border-subtle pl-3 text-12">
          {error && <p className="text-danger-primary">{t("planning.error")}</p>}
          {data?.length === 0 && <p className="text-secondary">{localText("Nothing has been changed yet.")}</p>}
          <ul className="space-y-1.5">
            {data?.map((change) => (
              <li key={change.id}>
                <span className="font-medium">{getDetailLabel(change.field)}:</span>{" "}
                {describeValue(change.field, change.before)} → {describeValue(change.field, change.after)}
                <span className="block text-tertiary">
                  {change.actor_name}, {new Date(change.created_at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
