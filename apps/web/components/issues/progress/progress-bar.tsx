/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { cn } from "@plane/utils";

/** The slim bar next to the number. Says nothing the number does not say, so it is hidden from screen readers. */
export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <span aria-hidden className={cn("block h-1.5 shrink-0 overflow-hidden rounded-full bg-layer-3", className)}>
      <span
        className={cn("block h-full rounded-full", value === 100 ? "bg-success-primary" : "bg-accent-primary")}
        style={{ width: `${value}%` }}
      />
    </span>
  );
}
