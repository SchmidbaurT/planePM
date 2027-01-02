/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
import { CalendarOutline } from "@makeplane/propel/icons";
import { localText, useTranslation } from "@plane/i18n";
import type { TIssue } from "@plane/types";
import { planningInputClass } from "@/components/project/view-controls";
import { planDates } from "@/helpers/bulk-change";
import type { TDatePlan, TDateWish } from "@/helpers/bulk-change";
import { useWorkCalendar } from "@/hooks/use-work-calendar";
import { ActionPopover } from "./action-popover";

const MAX_DAYS = 250;

type Props = {
  issues: TIssue[];
  isClosed: (issue: TIssue) => boolean;
  disabled: boolean;
  onChange: (updates: TDatePlan["updates"]) => void;
};

const describeLeftOut = ({ undated, closed }: TDatePlan) =>
  [
    undated > 0 && localText("Without dates, so they stay as they are: {count}.", { count: undated }),
    closed > 0 && localText("Done or cancelled, so they stay as they are: {count}.", { count: closed }),
  ]
    .filter(Boolean)
    .join(" ");

const describeAction = (plan: TDatePlan | undefined) => {
  const count = plan?.updates.length ?? 0;
  if (count === 0) return localText("Nothing to change");
  return count === 1 ? localText("Change one task") : localText("Change {count} tasks", { count });
};

export const DateAction = observer(function DateAction({ issues, isClosed, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const { days } = useWorkCalendar();
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<"shift" | "set">("shift");
  const [count, setCount] = useState("5");
  const [isEarlier, setIsEarlier] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  const amount = Number(count);
  const isAmountValid = Number.isInteger(amount) && amount >= 1 && amount <= MAX_DAYS;
  let wish: TDateWish | undefined;
  if (mode === "shift") wish = isAmountValid ? { shift: isEarlier ? -amount : amount } : undefined;
  else if (start || end) wish = { ...(start && { start_date: start }), ...(end && { target_date: end }) };
  const plan = wish && isOpen ? planDates(issues, wish, isClosed, days.daysOff) : undefined;
  const leftOut = plan && describeLeftOut(plan);

  return (
    <ActionPopover
      icon={<CalendarOutline className="size-4" />}
      label={localText("Dates")}
      disabled={disabled}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
    >
      <form
        className="w-72 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!plan || plan.reversed > 0 || plan.updates.length === 0) return;
          setIsOpen(false);
          onChange(plan.updates);
        }}
      >
        <fieldset className="flex gap-4 text-13">
          <legend className="sr-only">{localText("Dates")}</legend>
          {(["shift", "set"] as const).map((value) => (
            <label key={value} className="flex cursor-pointer items-center gap-1.5">
              <input type="radio" name="bulk-dates" checked={mode === value} onChange={() => setMode(value)} />
              {value === "shift" ? localText("Move") : localText("Set a date")}
            </label>
          ))}
        </fieldset>
        {mode === "shift" ? (
          <div className="flex items-center gap-2 text-13">
            <input
              type="number"
              min={1}
              max={MAX_DAYS}
              step={1}
              aria-label={localText("Working days")}
              className={`${planningInputClass} !w-20`}
              value={count}
              onChange={(event) => setCount(event.target.value)}
            />
            <span className="whitespace-nowrap">{localText("Working days")}</span>
            <select
              aria-label={localText("Direction")}
              className={planningInputClass}
              value={isEarlier ? "earlier" : "later"}
              onChange={(event) => setIsEarlier(event.target.value === "earlier")}
            >
              <option value="later">{localText("later")}</option>
              <option value="earlier">{localText("earlier")}</option>
            </select>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                [t("start_date"), start, setStart],
                [t("due_date"), end, setEnd],
              ] as const
            ).map(([label, value, setValue]) => (
              <label key={label} className="flex min-w-0 flex-col gap-1 text-12 text-secondary">
                {label}
                <input
                  type="date"
                  className={`${planningInputClass} !px-2`}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                />
              </label>
            ))}
            <p className="col-span-2 text-12 text-tertiary">{localText("An empty field leaves that date as it is.")}</p>
          </div>
        )}
        {plan && plan.reversed > 0 && (
          <p role="alert" className="text-12 text-danger-primary">
            {localText("Would start after their end: {count}. Please choose other dates.", { count: plan.reversed })}
          </p>
        )}
        {leftOut && <p className="text-12 text-tertiary">{leftOut}</p>}
        <Button
          type="submit"
          variant="primary"
          size="sm"
          stretch="auto"
          label={describeAction(plan)}
          disabled={!plan || plan.reversed > 0 || plan.updates.length === 0}
        />
      </form>
    </ActionPopover>
  );
});
