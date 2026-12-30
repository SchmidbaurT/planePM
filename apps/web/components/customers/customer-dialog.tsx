/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { observer } from "mobx-react";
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
import type { TCustomer } from "@plane/types";
import { planningInputClass } from "@/components/project/view-controls";
import { toLogo } from "@/helpers/logo-image";
import { useProjectProfile } from "@/hooks/store/use-project-profile";
import { CustomerLogo } from "./customer-logo";

type Props = {
  workspaceSlug: string;
  /** Left out for a new one */
  customer?: TCustomer;
  onSaved?: (customer: TCustomer) => void;
  onClose: () => void;
};

const FIELDS = ["name", "number", "contact_name", "contact_email", "contact_phone", "note"] as const;
type TField = (typeof FIELDS)[number];

const LABELS: Record<TField, string> = {
  name: "Name",
  number: "Customer number (SAP)",
  contact_name: "Contact person",
  contact_email: "E-mail",
  contact_phone: "Phone",
  note: "Note",
};
const MAX_LENGTH: Record<TField, number> = {
  name: 120,
  number: 30,
  contact_name: 120,
  contact_email: 254,
  contact_phone: 60,
  note: 2000,
};

const getMessage = (failure: unknown) => {
  const fields = (failure as { response?: { data?: Record<string, unknown> } })?.response?.data ?? {};
  if (fields.name) return localText("There already is a customer with this name.");
  if (fields.contact_email) return localText("The e-mail address is not valid.");
  return localText("The change could not be saved. Please reload the page and try again.");
};

export const CustomerDialog = observer(function CustomerDialog({ workspaceSlug, customer, onSaved, onClose }: Props) {
  const { t } = useTranslation();
  const { saveCustomer } = useProjectProfile();
  const [values, setValues] = useState<Record<TField, string>>(
    () => Object.fromEntries(FIELDS.map((field) => [field, customer?.[field] ?? ""])) as Record<TField, string>
  );
  const [isActive, setIsActive] = useState(customer?.is_active ?? true);
  const [logo, setLogo] = useState<Blob | null>();
  const [preview, setPreview] = useState<string | null>(null);
  const [message, setMessage] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // The one that was saved before the logo failed, so that trying again does not create a second one
  const savedId = useRef(customer?.id);

  useEffect(() => {
    if (!logo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(logo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);

  const chooseLogo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setMessage(undefined);
    try {
      setLogo(await toLogo(file));
    } catch {
      setMessage(localText("This file cannot be used as a logo. PNG, JPG, WebP and SVG work."));
    }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setIsSaving(true);
    setMessage(undefined);
    try {
      const data = { ...values, is_active: isActive };
      const saved = await saveCustomer(workspaceSlug, savedId.current, data);
      savedId.current = saved.id;
      if (logo !== undefined) await saveCustomer(workspaceSlug, saved.id, {}, logo);
      onSaved?.(saved);
      onClose();
    } catch (failure) {
      setMessage(getMessage(failure));
      setIsSaving(false);
    }
  };

  const hasLogo = logo ? true : logo === undefined && !!customer?.logo_url;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isSaving) onClose();
      }}
    >
      <DialogContent size="md">
        <DialogMain>
          <DialogHeader>
            <DialogTitle>{customer ? localText("Edit customer") : localText("New customer")}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <form className="space-y-4" onSubmit={(event) => void submit(event)}>
              <div className="flex items-center gap-4">
                {preview ? (
                  <span className="grid h-16 w-28 shrink-0 place-items-center overflow-hidden rounded-sm border border-subtle bg-white">
                    <img src={preview} alt="" className="h-full w-full object-contain p-1" />
                  </span>
                ) : (
                  <CustomerLogo customer={hasLogo ? customer : undefined} className="h-16 w-28" />
                )}
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={fileInput}
                    type="file"
                    className="hidden"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    aria-label={localText("Logo")}
                    onChange={(event) => void chooseLogo(event)}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    stretch="auto"
                    label={hasLogo ? localText("Change logo") : localText("Choose logo")}
                    onClick={() => fileInput.current?.click()}
                  />
                  {hasLogo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      stretch="auto"
                      label={t("remove")}
                      onClick={() => setLogo(null)}
                    />
                  )}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {FIELDS.map((field) => (
                  <label
                    key={field}
                    className={`flex flex-col gap-1 text-13 ${field === "note" ? "sm:col-span-2" : ""}`}
                  >
                    {localText(LABELS[field])}
                    {field === "note" ? (
                      <textarea
                        className={planningInputClass}
                        rows={3}
                        maxLength={MAX_LENGTH[field]}
                        value={values[field]}
                        onChange={(event) => setValues({ ...values, [field]: event.target.value })}
                      />
                    ) : (
                      <input
                        type={field === "contact_email" ? "email" : "text"}
                        className={planningInputClass}
                        required={field === "name"}
                        maxLength={MAX_LENGTH[field]}
                        value={values[field]}
                        onChange={(event) => setValues({ ...values, [field]: event.target.value })}
                      />
                    )}
                  </label>
                ))}
              </div>
              {customer && (
                <label className="flex items-start gap-2 text-13">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={isActive}
                    onChange={(event) => setIsActive(event.target.checked)}
                  />
                  <span>
                    {localText("Active")}
                    <span className="block text-12 text-secondary">
                      {localText("Inactive customers stay with their projects but are not offered for new ones.")}
                    </span>
                  </span>
                </label>
              )}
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
                  label={t("cancel")}
                  disabled={isSaving}
                  onClick={onClose}
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  stretch="auto"
                  label={t("save")}
                  disabled={isSaving || !values.name.trim()}
                />
              </div>
            </form>
          </DialogBody>
        </DialogMain>
      </DialogContent>
    </Dialog>
  );
});
