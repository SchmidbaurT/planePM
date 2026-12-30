/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@makeplane/propel/components/button";
import { Switch } from "@makeplane/propel/components/switch";
import { localText, useTranslation } from "@plane/i18n";
import type { TCalendarEntry } from "@plane/types";
import { planningInputClass } from "@/components/project/view-controls";
import { getWorkdaysBetween } from "@/helpers/work-calendar";

export type TEntryValues = Omit<TCalendarEntry, "id">;

type Props = {
  entry?: TCalendarEntry;
  /** The day that was clicked in the overview */
  day?: string;
  onSubmit: (values: TEntryValues) => Promise<boolean>;
  onCancel: () => void;
};

/** Longer than a year is a typing error, the server refuses it as well. */
const MAX_WORKDAYS = 262;

export function EntryForm({ entry, day = "", onSubmit, onCancel }: Props) {
  const { t } = useTranslation();
  const [values, setValues] = useState<TEntryValues>({
    name: entry?.name ?? localText("Company vacation"),
    start_date: entry?.start_date ?? day,
    end_date: entry?.end_date ?? day,
    is_day_off: entry?.is_day_off ?? false,
  });
  const [isSaving, setIsSaving] = useState(false);
  const switchId = useId();
  const change = (data: Partial<TEntryValues>) => setValues((current) => ({ ...current, ...data }));

  const hasDates = !!values.start_date && !!values.end_date;
  const isReversed = hasDates && values.end_date < values.start_date;
  const isTooLong = hasDates && !isReversed && getWorkdaysBetween(values.start_date, values.end_date) > MAX_WORKDAYS;
  const isValid = !!values.name.trim() && hasDates && !isReversed && !isTooLong;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isValid || isSaving) return;
    setIsSaving(true);
    await onSubmit({ ...values, name: values.name.trim() });
    setIsSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-subtle bg-layer-2 p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_10rem]">
        <label className="flex flex-col gap-1 text-12 text-secondary">
          {t("name")}
          <input
            type="text"
            className={planningInputClass}
            maxLength={60}
            value={values.name}
            onChange={(event) => change({ name: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-12 text-secondary">
          {localText("First day")}
          <input
            type="date"
            className={planningInputClass}
            value={values.start_date}
            onChange={(event) => change({ start_date: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-12 text-secondary">
          {localText("Last day")}
          <input
            type="date"
            className={planningInputClass}
            min={values.start_date || undefined}
            value={values.end_date}
            onChange={(event) => change({ end_date: event.target.value })}
          />
        </label>
      </div>
      <div className="flex items-start gap-2.5">
        <Switch
          size="sm"
          id={switchId}
          checked={values.is_day_off}
          onCheckedChange={(is_day_off) => change({ is_day_off })}
        />
        <label htmlFor={switchId} className="text-13">
          {localText("Day off for everyone")}
          <span className="block text-12 text-secondary">
            {values.is_day_off
              ? localText("Planning skips these days, like public holidays.")
              : localText("Only a hint. Tasks can still be planned during this time.")}
          </span>
        </label>
      </div>
      {(isReversed || isTooLong) && (
        <p role="alert" className="text-13 text-danger-primary">
          {isReversed
            ? localText("The end is before the start.")
            : localText("A period can be one year long at the most.")}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="md" stretch="auto" label={t("cancel")} onClick={onCancel} />
        <Button
          type="submit"
          variant="primary"
          size="md"
          stretch="auto"
          label={t("save")}
          disabled={!isValid || isSaving}
        />
      </div>
    </form>
  );
}
