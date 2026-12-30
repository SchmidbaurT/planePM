/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Popover, PopoverBody, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";
import { SelectTriggerChrome } from "@plane/blocks/select";
import type { SelectVariant } from "@plane/blocks/select";
import { useTranslation } from "@plane/i18n";
import type { TIssue } from "@plane/types";
import { cn } from "@plane/utils";
import { ProgressBar } from "./progress-bar";
import { ProgressEditor } from "./progress-editor";
import { useProgress } from "./use-progress";

type Props = {
  issue: TIssue;
  onChange: (data: Partial<TIssue>) => void;
  variant: SelectVariant;
  disabled?: boolean;
  className?: string;
  onClose?: () => void;
};

/** Slim bar with number for lists, boards and tables. A click opens the slider. */
export const ProgressSelect = observer(function ProgressSelect(props: Props) {
  const { issue, onChange, variant, disabled = false, className, onClose } = props;
  const [isOpen, setIsOpen] = useState(false);
  const { t } = useTranslation();
  const { value, text } = useProgress(issue);
  const label = t("planning.progress");

  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) onClose?.();
      }}
    >
      <PopoverTrigger
        render={
          <SelectTriggerChrome
            variant={variant}
            isActive={isOpen}
            className={className}
            label={text}
            aria-label={`${label}: ${text}`}
          >
            <span className="flex items-center gap-1.5">
              <ProgressBar value={value} className={cn(variant === "table-cell" ? "w-20" : "w-8")} />
              <span className="min-w-9 text-right tabular-nums">{text}</span>
            </span>
          </SelectTriggerChrome>
        }
      />
      <PopoverContent variant="rich" side="bottom" align="start">
        <PopoverBody tabIndex={0}>
          <div className="flex w-64 flex-col gap-1.5">
            <span className="text-body-xs-medium text-secondary">{label}</span>
            <ProgressEditor issue={issue} onChange={onChange} disabled={disabled} />
          </div>
        </PopoverBody>
      </PopoverContent>
    </Popover>
  );
});
