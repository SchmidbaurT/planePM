/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TPhase } from "@plane/types";
import { cn } from "@plane/utils";
import { getTextColor } from "@/helpers/phase";

type Props = { phase: Pick<TPhase, "name" | "short_name" | "color">; className?: string };

/** The short name on the colour of the phase. A thin edge keeps dark colours visible in dark mode. */
export function PhaseBadge({ phase, className }: Props) {
  const color = getTextColor(phase.color);
  return (
    <span
      title={phase.name}
      className={cn(
        "inline-flex h-4 min-w-6 shrink-0 items-center justify-center rounded-xs px-1 text-10 leading-none font-semibold",
        className
      )}
      style={{ backgroundColor: phase.color, color, boxShadow: `inset 0 0 0 1px ${color}59` }}
    >
      {phase.short_name}
    </span>
  );
}
