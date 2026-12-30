/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { localText } from "@plane/i18n";
import type { TProjectPhase } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { BLOCK_HEIGHT } from "@/components/gantt-chart/constants";
import { getPhaseIdOfRow, isPhaseRow } from "@/helpers/phase-plan";
import type { TPhaseSummary } from "@/helpers/phase-plan";
import { useTimeLineChartStore } from "@/hooks/use-timeline-chart";

/** The agreed period of each phase as a thin line below its bar, so that both can be compared. */
export const AgreedPeriods = observer(function AgreedPeriods({
  rowIds,
  plans,
  summaries,
}: {
  rowIds: string[];
  plans: Record<string, TProjectPhase>;
  summaries: Record<string, TPhaseSummary>;
}) {
  const { getPositionFromDateOnGantt, currentViewData } = useTimeLineChartStore();
  const dayWidth = currentViewData?.data.dayWidth ?? 0;
  return (
    <>
      {rowIds.map((rowId, index) => {
        const plan = isPhaseRow(rowId) ? plans[getPhaseIdOfRow(rowId) ?? ""] : undefined;
        if (!plan?.start_date || !plan.end_date) return null;
        const left = getPositionFromDateOnGantt(`${plan.start_date}T00:00:00`, 0);
        const right = getPositionFromDateOnGantt(`${plan.end_date}T00:00:00`, dayWidth);
        if (left === undefined || right === undefined) return null;
        const isLate = (summaries[rowId]?.deviation ?? 0) > 0;
        return (
          <div
            key={rowId}
            className={cn(
              "absolute z-[3] h-2 border-x border-current",
              isLate ? "text-danger-primary" : "text-tertiary"
            )}
            style={{ top: index * BLOCK_HEIGHT + 29, left, width: right - left }}
            title={localText("Agreed: {from} – {to}", {
              from: renderFormattedDate(plan.start_date) ?? "",
              to: renderFormattedDate(plan.end_date) ?? "",
            })}
          >
            <div className="mt-[3px] h-px w-full bg-current" />
          </div>
        );
      })}
    </>
  );
});
