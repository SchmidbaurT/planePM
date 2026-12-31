/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { useSWRConfig } from "swr";
import { Factory, Truck } from "lucide-react";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { Select } from "@plane/blocks/select";
import type { SelectVariant } from "@plane/blocks/select";
import { localText, useTranslation } from "@plane/i18n";
import type { TExecution, TIssue } from "@plane/types";
import { planningService } from "@/services/planning.service";

type TOption = { id: TExecution; name: string };

type Props = {
  issue: Pick<TIssue, "id" | "project_id" | "execution" | "supplier">;
  onChange: (data: Partial<TIssue>) => void | Promise<void>;
  variant: SelectVariant;
  disabled?: boolean;
  className?: string;
  onClose?: () => void;
  tooltip?: boolean;
  tabIndex?: number;
  /** The name of the supplier instead of the word for it, where nothing else says who it is */
  isSupplierShown?: boolean;
  /** A work item that is still being created has no bookings on the server */
  isNew?: boolean;
};

const getIcon = (execution: TExecution, className?: string) =>
  execution === "external" ? <Truck className={className} /> : <Factory className={className} />;

/** Whether the work is done in the own company. What goes to a supplier does not need the own machines any more. */
export const ExecutionSelect = observer(function ExecutionSelect(props: Props) {
  const { issue, onChange, variant, disabled, className, onClose, tooltip = true, tabIndex } = props;
  const { isSupplierShown = true, isNew = false } = props;
  const { t } = useTranslation();
  const { workspaceSlug } = useParams();
  const { mutate } = useSWRConfig();
  const [isAsking, setIsAsking] = useState(false);
  const label = t("planning.execution");
  const options: TOption[] = [
    { id: "internal", name: localText("Internal") },
    { id: "external", name: localText("External") },
  ];
  const selected = options.find(({ id }) => id === issue.execution) ?? options[0];
  const shown = selected.id === "external" && isSupplierShown && issue.supplier ? issue.supplier : selected.name;

  const choose = async (execution: TExecution) => {
    if (execution === selected.id) return;
    if (execution === "external" && !isNew && issue.project_id) {
      const booked = await planningService
        .requirements(String(workspaceSlug), issue.project_id, issue.id)
        // Who may not see the bookings is not asked about them
        .catch(() => []);
      if (booked.length > 0) return setIsAsking(true);
    }
    await onChange({ execution });
  };

  const answer = async (data: Partial<TIssue>) => {
    setIsAsking(false);
    await onChange({ execution: "external", ...data });
    await mutate(
      (key) => Array.isArray(key) && ["issue-resources", "portfolio", "resource-availability"].includes(String(key[0]))
    );
  };

  return (
    <>
      <Select<TOption>
        getValues={() => options}
        value={selected}
        onChange={(id: string) => void choose(id === "external" ? "external" : "internal")}
        disabled={disabled}
        placeholder={label}
        showSearch={false}
        pinSelected={false}
        onClose={onClose}
        getOptionValue={(option) => option.id}
        getOptionLabel={(option) => option.name}
        getOptionIcon={(option) => getIcon(option.id, "size-4 shrink-0")}
      >
        <Select.Trigger<TOption>
          disabled={disabled}
          variant={variant}
          tabIndex={tabIndex}
          className={className}
          prependIcon={getIcon(selected.id)}
          tooltip={tooltip ? { heading: label, emptyContent: selected.name } : undefined}
        >
          <span className="truncate">{shown}</span>
        </Select.Trigger>
      </Select>
      <ConfirmDialog
        isOpen={isAsking}
        isSubmitting={false}
        variant="primary"
        handleClose={() => void answer({})}
        handleSubmit={() => answer({ resource_requirements: [] })}
        title={localText("Release the resources?")}
        content={localText(
          "A supplier does this work from now on. Its own resources can then be used for other tasks."
        )}
        primaryButtonText={{ default: localText("Release") }}
        secondaryButtonText={localText("Keep them booked")}
      />
    </>
  );
});
