/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId, useState } from "react";
import { observer } from "mobx-react";
import { localText } from "@plane/i18n";
import type { TProjectProfile, TProjectProfileInput } from "@plane/types";
import { CustomerDialog } from "@/components/customers/customer-dialog";
import { CustomerSelect } from "@/components/customers/customer-select";
import { planningInputClass } from "@/components/project/view-controls";
import {
  CORROSION_CATEGORIES,
  getDetailLabel,
  getProjectKindLabel,
  getRalColor,
  isRalNumber,
  PROJECT_KINDS,
} from "@/helpers/project-details";

type Props = {
  workspaceSlug: string;
  values: TProjectProfileInput;
  onChange: (values: TProjectProfileInput) => void;
  /** Only what is known when a project is created */
  isShort?: boolean;
};

/** The fields of the project details, for the dialog and for new projects. */
export const ProjectDetailFields = observer(function ProjectDetailFields(props: Props) {
  const { workspaceSlug, values, onChange, isShort = false } = props;
  const id = useId();
  const [isAdding, setIsAdding] = useState(false);
  const set = (data: TProjectProfileInput) => onChange({ ...values, ...data });
  const text = (field: "number_switchgear" | "number_systems" | "corrosion_note" | "color_note", maxLength: number) => (
    <label className="flex flex-col gap-1 text-13">
      {getDetailLabel(field)}
      <input
        type="text"
        className={planningInputClass}
        maxLength={maxLength}
        value={values[field] ?? ""}
        onChange={(event) => set({ [field]: event.target.value })}
      />
    </label>
  );
  const color = getRalColor(values.color_ral ?? "");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1 text-13">
        <span id={id}>{getDetailLabel("customer")}</span>
        <CustomerSelect
          className={planningInputClass}
          labelledBy={id}
          value={values.customer_id ?? null}
          onChange={(customer_id) => set({ customer_id })}
          onAdd={() => setIsAdding(true)}
        />
      </div>
      <label className="flex flex-col gap-1 text-13">
        {getDetailLabel("kind")}
        <select
          className={planningInputClass}
          value={values.kind ?? ""}
          onChange={(event) => set({ kind: event.target.value as TProjectProfile["kind"] })}
        >
          <option value="">{localText("Not specified")}</option>
          {PROJECT_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {getProjectKindLabel(kind)}
            </option>
          ))}
        </select>
      </label>
      {text("number_switchgear", 40)}
      {text("number_systems", 40)}
      {!isShort && (
        <>
          <label className="flex flex-col gap-1 text-13">
            {getDetailLabel("corrosion")}
            <select
              className={planningInputClass}
              value={values.corrosion ?? ""}
              onChange={(event) => set({ corrosion: event.target.value as TProjectProfile["corrosion"] })}
            >
              <option value="">{localText("Not specified")}</option>
              {CORROSION_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
          {text("corrosion_note", 200)}
          <label className="flex flex-col gap-1 text-13">
            {getDetailLabel("color_ral")}
            <span className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                className={planningInputClass}
                maxLength={4}
                placeholder="7035"
                aria-invalid={!isRalNumber(values.color_ral ?? "")}
                value={values.color_ral ?? ""}
                onChange={(event) => set({ color_ral: event.target.value.replace(/\D/g, "") })}
              />
              <span
                className="size-9 shrink-0 rounded-sm border border-strong"
                style={{ backgroundColor: color }}
                title={color ? localText("Only an impression, screens show colours differently") : undefined}
              />
            </span>
          </label>
          {text("color_note", 200)}
        </>
      )}
      {isAdding && (
        <CustomerDialog
          workspaceSlug={workspaceSlug}
          onSaved={({ id: customer_id }) => set({ customer_id })}
          onClose={() => setIsAdding(false)}
        />
      )}
    </div>
  );
});
