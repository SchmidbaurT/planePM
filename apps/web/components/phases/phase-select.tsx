/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useMemo } from "react";
import { observer } from "mobx-react";
import { StackLayersOutline } from "@makeplane/propel/icons";
import { Select } from "@plane/blocks/select";
import type { SelectVariant } from "@plane/blocks/select";
import { localText, useTranslation } from "@plane/i18n";
import type { TPhase } from "@plane/types";
import { usePhase } from "@/hooks/store/use-phase";
import { PhaseBadge } from "./phase-badge";

type Props = {
  value: string | null | undefined;
  onChange: (phaseId: string | null) => void;
  variant: SelectVariant;
  /** Only the short name, for rows with little room. The full name is in the tooltip. */
  isShort?: boolean;
  disabled?: boolean;
  className?: string;
  onClose?: () => void;
  tooltip?: boolean;
  tabIndex?: number;
};

type TOption = Pick<TPhase, "id" | "name" | "short_name" | "color">;

const NONE = "";

/** Picks one of the phases of the workspace. Switched off ones are only shown where they are set already. */
export const PhaseSelect = observer(function PhaseSelect(props: Props) {
  const { value, onChange, variant, isShort = false, disabled, className, onClose, tooltip = true, tabIndex } = props;
  const { t } = useTranslation();
  const { activePhases, getPhaseById } = usePhase();
  const selected = getPhaseById(value) ?? null;
  const label = t("planning.phase");
  const noneLabel = localText("Without phase");

  const none = useMemo<TOption>(() => ({ id: NONE, name: noneLabel, short_name: "", color: "" }), [noneLabel]);
  const getValues = useCallback(
    async ({ search }: { search?: string }) => {
      const query = search?.trim().toLowerCase();
      const results: TOption[] = activePhases.filter(
        (phase) => !query || phase.name.toLowerCase().includes(query) || phase.short_name.toLowerCase() === query
      );
      return { results };
    },
    [activePhases]
  );

  return (
    <Select<TOption>
      infinite
      getValues={getValues}
      value={selected}
      onChange={(id: string) => onChange(id || null)}
      disabled={disabled}
      placeholder={label}
      searchPlaceholder={t("search")}
      onClose={onClose}
      headerItems={[none]}
      getOptionValue={(option) => option.id}
      getOptionLabel={(option) => option.name}
      getOptionIcon={(option) =>
        option.id === NONE ? <StackLayersOutline className="size-4 shrink-0" /> : <PhaseBadge phase={option} />
      }
    >
      <Select.Trigger<TOption>
        disabled={disabled}
        variant={variant}
        tabIndex={tabIndex}
        className={className}
        prependIcon={selected ? undefined : <StackLayersOutline />}
        tooltip={tooltip ? { heading: label, emptyContent: noneLabel } : undefined}
      >
        {selected ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <PhaseBadge phase={selected} />
            {!isShort && <span className="truncate">{selected.name}</span>}
          </span>
        ) : isShort ? null : (
          <span className="truncate">{label}</span>
        )}
      </Select.Trigger>
    </Select>
  );
});
