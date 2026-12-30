/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@makeplane/propel/components/button";
import { InputField } from "@makeplane/propel/components/input-field";
import { Popover, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";
import { ColorSwatchPicker } from "@plane/blocks/common";
import { localText, useTranslation } from "@plane/i18n";
import type { TPhase } from "@plane/types";
import { isTooSimilar, PHASE_COLORS, RESERVED_RED } from "@/helpers/phase";

type TValues = Pick<TPhase, "name" | "short_name" | "color">;

type Props = {
  phase?: TPhase;
  /** The other phases, to point out names and colours that are taken */
  others: TPhase[];
  onSubmit: (values: TValues) => Promise<void>;
  onCancel: () => void;
};

const same = (first: string, second: string) => first.trim().toLowerCase() === second.trim().toLowerCase();

export function PhaseForm({ phase, others, onSubmit, onCancel }: Props) {
  const { t } = useTranslation();
  const [values, setValues] = useState<TValues>(() => ({
    name: phase?.name ?? "",
    short_name: phase?.short_name ?? "",
    color:
      phase?.color ??
      PHASE_COLORS.find((color) => others.every((other) => !isTooSimilar(color, other.color))) ??
      PHASE_COLORS[0],
  }));
  const [isSaving, setIsSaving] = useState(false);
  const change = (data: Partial<TValues>) => setValues((current) => ({ ...current, ...data }));

  const isNameTaken = others.some((other) => same(other.name, values.name));
  const isShortNameTaken = others.some((other) => same(other.short_name, values.short_name));
  const similar = others.find((other) => isTooSimilar(other.color, values.color));
  const isValid = !!values.name.trim() && !!values.short_name.trim() && !isNameTaken && !isShortNameTaken;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isValid || isSaving) return;
    setIsSaving(true);
    await onSubmit(values).finally(() => setIsSaving(false));
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-subtle bg-layer-2 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                className="mt-px grid size-8 shrink-0 place-items-center rounded-md border border-subtle-1 outline-none focus-visible:ring-2 focus-visible:ring-accent-strong"
                aria-label={t("aria_labels.color_picker.open")}
              >
                <span className="size-4 rounded-sm" style={{ backgroundColor: values.color }} />
              </button>
            }
          />
          <PopoverContent variant="rich" side="bottom" align="start">
            <ColorSwatchPicker value={values.color} colors={PHASE_COLORS} onChange={(color) => change({ color })} />
          </PopoverContent>
        </Popover>
        <div className="min-w-48 flex-1">
          <InputField
            size="lg"
            orientation="vertical"
            type="text"
            name="name"
            aria-label={t("name")}
            placeholder={t("name")}
            value={values.name}
            maxLength={60}
            onChange={(event) => change({ name: event.target.value })}
            error={isNameTaken ? localText("This name is already used.") : undefined}
          />
        </div>
        <div className="w-32">
          <InputField
            size="lg"
            orientation="vertical"
            type="text"
            name="short_name"
            aria-label={localText("Short name")}
            placeholder={localText("Short name")}
            value={values.short_name}
            maxLength={4}
            onChange={(event) => change({ short_name: event.target.value.toUpperCase() })}
            error={isShortNameTaken ? localText("Already used.") : undefined}
          />
        </div>
      </div>
      {isTooSimilar(values.color, RESERVED_RED) ? (
        <p className="text-caption-md-regular text-warning-primary">
          {localText(
            "This colour is close to the red used for errors and blocked tasks. Another one is easier to tell apart."
          )}
        </p>
      ) : (
        similar && (
          <p className="text-caption-md-regular text-warning-primary">
            {localText("This colour is close to the one of “{name}”. Another one is easier to tell apart.", {
              name: similar.name,
            })}
          </p>
        )
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="md" stretch="auto" label={t("cancel")} onClick={onCancel} />
        <Button
          type="submit"
          variant="primary"
          size="md"
          stretch="auto"
          label={phase ? t("save") : t("add")}
          loading={isSaving}
          disabled={!isValid}
        />
      </div>
    </form>
  );
}
