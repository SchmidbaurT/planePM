/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { localText } from "@plane/i18n";
import type { TPhase } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import type { TPhaseState, TPhaseSummary } from "@/helpers/phase-plan";

/** Work items without a phase are shown in the grey of a task that has not begun. */
export const NO_PHASE_COLOR = "#8B8D98";

export const getStateLabel = (state: TPhaseState) =>
  localText(
    { empty: "No tasks yet", planned: "Nothing begun yet", running: "In progress", late: "Late", done: "Completed" }[
      state
    ]
  );

export const describeDeviation = (days: number) => {
  if (days === 1) return localText("1 day later than agreed");
  if (days > 1) return localText("{count} days later than agreed", { count: days });
  if (days === -1) return localText("1 day earlier than agreed");
  return localText("{count} days earlier than agreed", { count: -days });
};

/** The bar over all work items of a phase, filled as far as the work has come. */
export function PhaseBar({ phase, summary }: { phase: TPhase | null; summary: TPhaseSummary }) {
  const color = phase?.color ?? NO_PHASE_COLOR;
  const title = [
    phase?.name ?? localText("No phase"),
    [summary.start_date, summary.end_date]
      .filter(Boolean)
      .map((date) => renderFormattedDate(date))
      .join(" – "),
    `${summary.progress} %`,
    getStateLabel(summary.state),
  ].join(" · ");
  return (
    <div className="flex h-full w-full items-start pt-1" title={title}>
      <div
        className="relative h-4 w-full overflow-hidden rounded-xs"
        style={{ boxShadow: `inset 0 0 0 1px ${color}` }}
        role="img"
        aria-label={title}
      >
        <div className="absolute inset-0 opacity-30" style={{ backgroundColor: color }} />
        <div className="absolute inset-y-0 left-0" style={{ backgroundColor: color, width: `${summary.progress}%` }} />
      </div>
    </div>
  );
}
