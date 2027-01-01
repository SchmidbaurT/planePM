/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { localText } from "@plane/i18n";
import type { TCustomerPlanOptions, TCustomerPlanOverview } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { planningInputClass } from "@/components/project/view-controls";

type Props = {
  overview: TCustomerPlanOverview;
  options: TCustomerPlanOptions;
  onChange: (options: TCustomerPlanOptions) => void;
};

// A phase that was left out last time does not have to be there any more
const getShown = (items: { id: string }[], hidden: string[]) => items.filter(({ id }) => !hidden.includes(id)).length;

/** What the customer gets to see, and how */
export function CustomerPlanOptions({ overview, options, onChange }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const set = (data: Partial<TCustomerPlanOptions>) => onChange({ ...options, ...data });
  const shown =
    getShown(overview.phases, options.hidden_phases) + getShown(overview.milestones, options.hidden_milestones);
  const total = overview.phases.length + overview.milestones.length;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-13">
          {localText("What it contains")}
          <select
            className={planningInputClass}
            value={options.detail}
            onChange={(event) => set({ detail: event.target.value as TCustomerPlanOptions["detail"] })}
          >
            <option value="phases">{localText("Only phases and milestones")}</option>
            <option value="tasks">{localText("With the main tasks")}</option>
            <option value="subtasks">{localText("With all tasks")}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-13">
          {localText("Language of the document")}
          <select
            className={planningInputClass}
            value={options.language}
            onChange={(event) => set({ language: event.target.value as TCustomerPlanOptions["language"] })}
          >
            <option value="de">{localText("German")}</option>
            <option value="en">{localText("English")}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-13">
          {localText("Paper size")}
          <select
            className={planningInputClass}
            value={options.page_size}
            onChange={(event) => set({ page_size: event.target.value as TCustomerPlanOptions["page_size"] })}
          >
            <option value="A4">{localText("A4 landscape")}</option>
            <option value="A3">{localText("A3 landscape")}</option>
          </select>
        </label>
      </div>
      {options.detail !== "phases" && (
        <p className="text-12 text-secondary">{localText("The customer can read the names of the tasks.")}</p>
      )}
      {options.language === "en" && (
        <p className="text-12 text-secondary">
          {localText(
            "Names you have entered yourself stay as they are. Only standard phases and common milestones are translated."
          )}
        </p>
      )}
      <label className="flex items-center gap-2 text-13">
        <input
          type="checkbox"
          checked={options.shows_progress}
          onChange={(event) => set({ shows_progress: event.target.checked })}
        />
        {localText("Show the progress")}
      </label>
      {total > 0 && (
        <section className="text-13">
          <button
            type="button"
            className="flex items-center gap-1 text-secondary hover:text-primary"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {localText("Phases and milestones: {shown} of {total} are shown", { shown, total })}
          </button>
          {isOpen && (
            <div className="mt-2 grid gap-4 rounded-lg border border-subtle p-3 sm:grid-cols-2">
              <Choice
                title={localText("Phases")}
                items={overview.phases.map(({ id, name }) => ({ id, name }))}
                hidden={options.hidden_phases}
                onChange={(hidden_phases) => set({ hidden_phases })}
              />
              <Choice
                title={localText("Milestones")}
                items={overview.milestones.map(({ id, name, date }) => ({
                  id,
                  name,
                  note: renderFormattedDate(date),
                }))}
                hidden={options.hidden_milestones}
                onChange={(hidden_milestones) => set({ hidden_milestones })}
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

type ChoiceProps = {
  title: string;
  items: { id: string; name: string; note?: string }[];
  hidden: string[];
  onChange: (hidden: string[]) => void;
};

function Choice({ title, items, hidden, onChange }: ChoiceProps) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 font-medium">{title}</legend>
      {items.map(({ id, name, note }) => (
        <label key={id} className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={!hidden.includes(id)}
            onChange={(event) =>
              onChange(event.target.checked ? hidden.filter((value) => value !== id) : [...hidden, id])
            }
          />
          <span className="min-w-0 break-words">
            {name}
            {note && <span className="ml-1.5 text-12 text-tertiary">{note}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
