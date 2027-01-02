/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { cn } from "@plane/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";

/** Also for the selects next to it. They have no value here, and would look switched off otherwise. */
export const BULK_BUTTON = "h-7 text-13 text-secondary [&_*]:text-secondary";

type Props = {
  icon: ReactNode;
  label: string;
  disabled: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  children: ReactNode;
};

/** A button that looks like the selects next to it, for choices that need more than one click */
export function ActionPopover({ icon, label, disabled, isOpen, onOpenChange, children }: Props) {
  return (
    <Popover open={isOpen} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <button
            type="button"
            disabled={disabled}
            className={cn(
              "flex items-center gap-1.5 rounded-md border border-strong px-2 hover:bg-layer-1 disabled:cursor-not-allowed disabled:opacity-60",
              BULK_BUTTON
            )}
          >
            {icon}
            {label}
          </button>
        }
      />
      <PopoverContent variant="rich" side="top" align="start" aria-label={label}>
        {children}
      </PopoverContent>
    </Popover>
  );
}
