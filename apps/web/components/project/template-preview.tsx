/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import useSWR from "swr";
import { TriangleAlert } from "lucide-react";
import { localText, useTranslation } from "@plane/i18n";
import type { TTemplateDates } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { usePhase } from "@/hooks/store/use-phase";
import { projectTemplateService } from "@/services/project/project-template.service";

const format = (day: string) => renderFormattedDate(day) ?? "";

/** What the plan would look like, and what stands in its way, before anything is created */
export function TemplatePreview({
  workspace,
  templateId,
  dates,
  hasResources,
}: {
  workspace: string;
  templateId: string;
  dates: TTemplateDates;
  /** Whether the resources of the template are booked as well */
  hasResources: boolean;
}) {
  const { t } = useTranslation();
  const { getPhaseById } = usePhase();
  const { data, error } = useSWR(["template-preview", workspace, templateId, dates], () =>
    projectTemplateService.preview(workspace, templateId, dates)
  );
  if (error)
    return (
      <p role="alert" className="text-12 text-danger-primary">
        {t("planning.error")}
      </p>
    );
  if (!data)
    return (
      <p role="status" className="text-12 text-secondary">
        {t("loading")}
      </p>
    );
  if (!data.start_date) return null;
  const problems: string[] = [];
  if (data.is_in_past) problems.push(localText("With this date the project would have had to start already."));
  if (data.broken_dependencies > 0)
    problems.push(
      localText("In the template itself {count} dependencies do not fit the dates.", {
        count: data.broken_dependencies,
      })
    );
  return (
    <div className="space-y-3 rounded-md border border-subtle p-3 text-12" data-testid="template-preview">
      <p className="text-13 font-medium">
        {localText("{start} to {end}", { start: format(data.start_date), end: format(data.end_date) })}
      </p>
      {problems.map((text) => (
        <p key={text} role="status" className="flex gap-1.5 text-warning-primary">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          {text}
        </p>
      ))}
      {hasResources && data.resource_conflict_count > 0 && (
        <div role="alert" className="flex gap-1.5 text-danger-primary">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <div>
            {localText("These resources are booked already:")}
            <ul>
              {data.resource_conflicts.map(({ resource, start_date, end_date }) => (
                <li key={`${resource}-${start_date}-${end_date}`}>
                  {resource}: {format(start_date)}
                  {end_date !== start_date && ` – ${format(end_date)}`}
                </li>
              ))}
            </ul>
            {data.resource_conflict_count > data.resource_conflicts.length &&
              localText("{count} more", { count: data.resource_conflict_count - data.resource_conflicts.length })}
          </div>
        </div>
      )}
      {(data.phases.length > 0 || data.milestones.length > 0) && (
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <ul className="space-y-1">
            {data.phases.map(({ id, start_date, end_date }) => {
              const phase = getPhaseById(id);
              return phase ? (
                <li key={id} className="flex items-center gap-2">
                  <PhaseBadge phase={phase} />
                  <span className="min-w-0 flex-1 truncate">{phase.name}</span>
                  <span className="text-secondary tabular-nums">
                    {format(start_date)} – {format(end_date)}
                  </span>
                </li>
              ) : null;
            })}
          </ul>
          <ul className="space-y-1">
            {data.milestones.map(({ name, kind, date }) => (
              <li key={`${name}-${date}`} className="flex items-center gap-2">
                <MilestoneKindIcon kind={kind} size={14} className="shrink-0 text-tertiary" />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                <span className="text-secondary tabular-nums">{format(date)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
