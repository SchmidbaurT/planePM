/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext, useId, useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { TriangleAlert } from "lucide-react";
import { setToast } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import type { TExternalWork } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { planningInputClass } from "@/components/project/view-controls";
import { isOverdue } from "@/helpers/external-work";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { StoreContext } from "@/lib/store-context";
import { planningService } from "@/services/planning.service";

type Props = { workspaceSlug: string; projectId: string; issueId: string; disabled: boolean };
type TField = "supplier" | "order_number" | "sent_on" | "returns_on";

/** Who does the work, and when it leaves and comes back. Every field is optional and saved when it is left. */
export const ExternalWorkDetails = observer(function ExternalWorkDetails(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const { t } = useTranslation();
  const id = useId();
  const { updateIssue } = useContext(StoreContext).issue.issues;
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { data, error, mutate } = useSWR(["external-work", workspaceSlug, projectId, issueId], () =>
    planningService.externalWork(workspaceSlug, projectId, issueId)
  );
  const { data: suppliers, mutate: reloadSuppliers } = useSWR(disabled ? null : ["suppliers", workspaceSlug], () =>
    planningService.suppliers(workspaceSlug)
  );
  const [draft, setDraft] = useState<Partial<TExternalWork>>({});
  if (error) return <p className="text-12 text-danger-primary">{t("planning.error")}</p>;
  if (!data) return null;
  const values = { ...data, ...draft };

  const save = async (field: TField) => {
    const value = draft[field];
    if (value === undefined || value === data[field]) return;
    try {
      const saved = await planningService.saveExternalWork(workspaceSlug, projectId, issueId, { [field]: value });
      await mutate(saved, { revalidate: false });
      updateIssue(issueId, { supplier: saved.supplier, returns_on: saved.returns_on });
      if (field === "supplier") void reloadSuppliers();
    } catch (failure) {
      const isOrder =
        (failure as { response?: { data?: { code?: string } } })?.response?.data?.code === "RETURNS_BEFORE_SENT";
      setToast({
        type: "error",
        title: t("error"),
        message: isOrder
          ? localText("It can not come back before it is sent.")
          : localText("The change could not be saved. Please reload the page and try again."),
      });
    }
    setDraft(({ [field]: _, ...rest }) => rest);
  };

  const input = (field: TField, label: string, type: "text" | "date", maxLength?: number) => (
    <label className="flex min-w-0 flex-col gap-1 text-12 text-tertiary">
      {label}
      <input
        type={type}
        className={`${planningInputClass} px-2 py-1 text-primary`}
        list={field === "supplier" ? id : undefined}
        maxLength={maxLength}
        disabled={disabled}
        value={values[field] ?? ""}
        onChange={(event) => setDraft({ ...draft, [field]: event.target.value || (type === "date" ? null : "") })}
        onBlur={() => void save(field)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </label>
  );

  return (
    <div className="rounded-md border border-subtle p-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        {input("supplier", localText("Supplier"), "text", 120)}
        {input("order_number", localText("Order number"), "text", 40)}
        {input("sent_on", localText("Sent on"), "date")}
        {input("returns_on", localText("Expected back"), "date")}
      </div>
      <datalist id={id}>
        {suppliers?.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {isOverdue(getIssueById(issueId)?.returns_on) && (
        <p className="mt-2 text-12 text-danger-primary">{localText("The day it was expected back has passed.")}</p>
      )}
      {data.too_late_for.length > 0 && (
        <div role="status" className="mt-2 flex gap-1.5 text-12 text-warning-primary">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <span>
            {localText("It comes back too late for:")}
            {data.too_late_for.map((issue) => (
              <span key={issue.id} className="block">
                {localText("{name}, starts {date}", {
                  name: issue.name,
                  date: renderFormattedDate(issue.start_date ?? undefined) ?? "",
                })}
              </span>
            ))}
          </span>
        </div>
      )}
    </div>
  );
});
