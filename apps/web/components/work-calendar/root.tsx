/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@makeplane/propel/components/button";
import { Switch } from "@makeplane/propel/components/switch";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import type { TCalendarEntry } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { SettingsHeading } from "@/components/settings/heading";
import { formatPeriod, getEntriesWithin } from "@/helpers/work-calendar";
import { useWorkCalendar } from "@/hooks/use-work-calendar";
import { workCalendarService } from "@/services/work-calendar.service";
import { EntryForm } from "./entry-form";
import { YearOverview } from "./year-overview";

type Props = { workspaceSlug: string; isEditable: boolean };

const NEW = "new";
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const getWeekday = (date: string) => localText(WEEKDAYS[new Date(`${date}T00:00:00`).getDay()]);

function StepButton({ label, isDisabled, onClick, children }: React.PropsWithChildren<TStepButton>) {
  return (
    <button
      type="button"
      className="flex size-7 items-center justify-center rounded-sm hover:bg-layer-1 disabled:opacity-40"
      aria-label={label}
      title={label}
      disabled={isDisabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
type TStepButton = { label: string; isDisabled: boolean; onClick: () => void };

/** Where public holidays are switched on and off and company vacations are entered. */
export const WorkCalendarRoot = observer(function WorkCalendarRoot({ workspaceSlug, isEditable }: Props) {
  const { t } = useTranslation();
  const { calendar, days, error, reload } = useWorkCalendar();
  const [year, setYear] = useState(() => new Date().getFullYear());
  // The entry being edited, or NEW together with the day that was clicked
  const [editing, setEditing] = useState<{ id: string; day?: string }>();
  const [toDelete, setToDelete] = useState<TCalendarEntry>();
  const [isBusy, setIsBusy] = useState(false);

  const attempt = async (action: () => Promise<unknown>) => {
    setIsBusy(true);
    try {
      await action();
      await reload();
      return true;
    } catch {
      setToast({
        type: "error",
        title: t("error"),
        message: localText("The change could not be saved. Please reload the page and try again."),
      });
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const years = new Set((calendar?.holidays[0]?.dates ?? []).map((date) => Number(date.slice(0, 4))));
  const holidays = (calendar?.holidays ?? []).flatMap((holiday) => {
    const date = holiday.dates.find((value) => value.startsWith(`${year}-`));
    return date ? [{ ...holiday, date }] : [];
  });
  const entries = getEntriesWithin(`${year}-01-01`, `${year}-12-31`, calendar?.entries ?? []);

  const save = async (action: () => Promise<TCalendarEntry>) => {
    const isSaved = await attempt(async () => {
      const { start_date, end_date } = await action();
      // What was entered has to be visible afterwards
      if (!start_date.startsWith(`${year}`) && !end_date.startsWith(`${year}`)) setYear(Number(start_date.slice(0, 4)));
    });
    if (isSaved) setEditing(undefined);
    return isSaved;
  };

  return (
    <div id="work-calendar-top" className="flex w-full flex-col gap-y-6">
      <SettingsHeading
        title={t("planning.work_calendar")}
        description={localText("Public holidays and company vacations. They apply to every project.")}
        control={
          <div className="flex items-center gap-1">
            <StepButton
              label={localText("Previous year")}
              isDisabled={!years.has(year - 1)}
              onClick={() => setYear(year - 1)}
            >
              <ChevronLeft size={16} />
            </StepButton>
            <span className="w-12 text-center text-14 font-medium" aria-live="polite">
              {year}
            </span>
            <StepButton
              label={localText("Next year")}
              isDisabled={!years.has(year + 1)}
              onClick={() => setYear(year + 1)}
            >
              <ChevronRight size={16} />
            </StepButton>
          </div>
        }
      />
      {error && (
        <p role="alert" className="text-13 text-danger-primary">
          {t("planning.error")}
        </p>
      )}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-14 font-medium">{localText("Company vacation and own days")}</h4>
          {isEditable && (
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              label={localText("Add period")}
              onClick={() => setEditing({ id: NEW })}
            />
          )}
        </div>
        {editing?.id === NEW && (
          <EntryForm
            key={editing.day}
            day={editing.day}
            onCancel={() => setEditing(undefined)}
            onSubmit={(values) => save(() => workCalendarService.create(workspaceSlug, values))}
          />
        )}
        {calendar && entries.length === 0 && editing?.id !== NEW && (
          <p className="rounded-lg border border-subtle p-4 text-13 text-secondary">
            {localText("Nothing has been entered for {year} yet.", { year })}
          </p>
        )}
        {entries.map((entry) =>
          editing?.id === entry.id ? (
            <EntryForm
              key={entry.id}
              entry={entry}
              onCancel={() => setEditing(undefined)}
              onSubmit={(values) => save(() => workCalendarService.update(workspaceSlug, entry.id, values))}
            />
          ) : (
            <div
              key={entry.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-subtle px-4 py-2.5 text-13"
            >
              <span className="size-3 shrink-0 rounded-xs bg-warning-primary/40" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{entry.name}</span>
                <span className="block text-12 text-secondary">{formatPeriod(entry)}</span>
              </span>
              <span className="text-12 text-tertiary">
                {entry.is_day_off ? localText("Day off, planning skips it") : localText("Hint, planning goes on")}
              </span>
              {isEditable && (
                <span className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    stretch="auto"
                    label={t("edit")}
                    onClick={() => setEditing({ id: entry.id })}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    stretch="auto"
                    label={t("delete")}
                    onClick={() => setToDelete(entry)}
                  />
                </span>
              )}
            </div>
          )
        )}
      </section>
      <section className="space-y-3">
        <div>
          <h4 className="text-14 font-medium">{localText("Overview {year}", { year })}</h4>
          {isEditable && (
            <p className="text-12 text-secondary">{localText("Click a day to enter a period that begins on it.")}</p>
          )}
        </div>
        <YearOverview
          year={year}
          days={days}
          onSelect={
            isEditable
              ? (day) => {
                  setEditing({ id: NEW, day });
                  document.getElementById("work-calendar-top")?.scrollIntoView({ behavior: "smooth" });
                }
              : undefined
          }
        />
      </section>
      <section className="space-y-2">
        <div>
          <h4 className="text-14 font-medium">{localText("Public holidays in Bavaria")}</h4>
          <p className="text-12 text-secondary">
            {localText("They are worked out for every year. One that you switch off is an ordinary working day.")}
          </p>
        </div>
        <ul className="divide-y divide-subtle rounded-lg border border-subtle">
          {holidays.map((holiday) => (
            <li key={holiday.key} className="flex items-center gap-3 px-4 py-2 text-13">
              <span className={cn("min-w-0 flex-1 truncate", { "text-tertiary line-through": !holiday.is_active })}>
                {holiday.name}
              </span>
              <span className="text-secondary">
                {getWeekday(holiday.date)}, {renderFormattedDate(holiday.date)}
              </span>
              <Switch
                size="sm"
                aria-label={holiday.name}
                checked={holiday.is_active}
                disabled={!isEditable || isBusy}
                onCheckedChange={(isActive) =>
                  void attempt(() => workCalendarService.switchHoliday(workspaceSlug, holiday.key, isActive))
                }
              />
            </li>
          ))}
        </ul>
      </section>
      <ConfirmDialog
        isOpen={!!toDelete}
        isSubmitting={isBusy}
        handleClose={() => setToDelete(undefined)}
        handleSubmit={async () => {
          if (toDelete) await attempt(() => workCalendarService.remove(workspaceSlug, toDelete.id));
          setToDelete(undefined);
        }}
        title={localText("Delete period")}
        content={localText("Delete “{name}”? The dates of tasks stay as they are.", { name: toDelete?.name ?? "" })}
      />
    </div>
  );
});
