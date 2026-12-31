/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { orderBy, sortBy } from "lodash-es";
import { Link } from "react-router";
import { ChevronDown, ChevronRight } from "lucide-react";
import { localText, useTranslation } from "@plane/i18n";
import { cn, renderFormattedDate } from "@plane/utils";
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { BUFFER_COLORS, MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import { useWorkspaceMilestones } from "@/components/project/milestones";
import { ProjectHead } from "@/components/project-head/project-head";
import { describeDeliveryBuffer, getBufferLevel, getCountdown, getWeekLabel, toLocalISODate } from "@/helpers/deadline";
import { getAxis, getPosition, placeLabels } from "@/helpers/milestone-axis";
import { getDaysBetween } from "@/helpers/timeline-dependencies";
import type { TWorkspaceMilestone } from "@/services/project/milestone.service";
import { describeReason, getPeriodLabel, getSummary, StateDiamond, StateLabel, TimeAxis, useWidth } from "./axis";
import { ProjectMilestonesHeader } from "./project-header";

type Props = {
  workspaceSlug: string;
  projectId: string;
  /** The milestone whose dialog is open */
  selectedId?: string;
  onSelect: (id?: string) => void;
};

/** All milestones of a project: on a time axis, and below it as a list with what puts them at risk. */
export const ProjectMilestonesRoot = observer(function ProjectMilestonesRoot(props: Props) {
  const { workspaceSlug, projectId, selectedId, onSelect } = props;
  const { t } = useTranslation();
  const [isReachedShown, setIsReachedShown] = useState(false);
  const { data, error } = useWorkspaceMilestones(workspaceSlug);
  const milestones = sortBy(
    data?.filter((milestone) => milestone.project_id === projectId),
    "target_date"
  );
  const open = milestones.filter(({ state }) => state !== "reached");
  const reached = orderBy(
    milestones.filter(({ state }) => state === "reached"),
    "target_date",
    "desc"
  );
  return (
    <>
      <AppHeader
        header={
          <ProjectMilestonesHeader
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            milestoneId={selectedId}
            onMilestone={onSelect}
          />
        }
      />
      <ProjectHead />
      <ContentWrapper>
        {error ? (
          <p role="alert" className="p-5 text-13 text-danger-primary">
            {t("planning.error")}
          </p>
        ) : !data ? (
          <p role="status" className="p-5 text-13 text-secondary">
            {t("loading")}
          </p>
        ) : milestones.length === 0 ? (
          <p className="p-5 text-13 text-secondary">
            {localText("No milestones yet. The delivery date is a good first one.")}
          </p>
        ) : (
          <div className="h-full overflow-y-auto">
            <ProjectAxis milestones={milestones} onSelect={onSelect} />
            <ul className="divide-y divide-subtle border-t border-subtle">
              {open.map((milestone) => (
                <MilestoneRow
                  key={milestone.id}
                  workspaceSlug={workspaceSlug}
                  milestone={milestone}
                  onSelect={onSelect}
                />
              ))}
            </ul>
            {reached.length > 0 && (
              <section className="border-t border-subtle">
                <button
                  type="button"
                  className="flex w-full items-center gap-1.5 bg-layer-1 px-5 py-2 text-left text-13 text-secondary"
                  aria-expanded={isReachedShown}
                  onClick={() => setIsReachedShown(!isReachedShown)}
                >
                  {isReachedShown ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  {localText("Reached ({count})", { count: reached.length })}
                </button>
                {isReachedShown && (
                  <ul className="divide-y divide-subtle">
                    {reached.map((milestone) => (
                      <MilestoneRow
                        key={milestone.id}
                        workspaceSlug={workspaceSlug}
                        milestone={milestone}
                        onSelect={onSelect}
                      />
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        )}
      </ContentWrapper>
    </>
  );
});

const LABEL_WIDTH = 148;
const LABEL_HEIGHT = 40;
const LABEL_TOP = 40;

function ProjectAxis({ milestones, onSelect }: { milestones: TWorkspaceMilestone[]; onSelect: (id: string) => void }) {
  const [setElement, width] = useWidth();
  const axis = getAxis(
    milestones.flatMap(({ target_date, end_date, original_target_date }) => [
      target_date,
      original_target_date,
      ...(end_date ? [end_date] : []),
    ]),
    toLocalISODate(new Date())
  );
  const getLeft = (date: string) => getPosition(axis, date) * width;
  const labels = placeLabels(
    milestones.map(({ target_date }) => getLeft(target_date)),
    LABEL_WIDTH,
    width
  );
  const height = LABEL_TOP + (Math.max(...labels.map(({ row }) => row)) + 1) * LABEL_HEIGHT + 8;
  return (
    <div className="overflow-x-auto px-5 pt-3">
      <div ref={setElement} className="min-w-[640px]">
        <TimeAxis axis={axis} width={width}>
          <div style={{ height }}>
            <span className="absolute inset-x-0 top-5 border-t border-strong" />
            {width > 0 &&
              milestones.map((milestone, index) => {
                const { target_date, end_date, original_target_date: original } = milestone;
                const left = getLeft(target_date);
                return (
                  <div key={milestone.id}>
                    {original !== target_date && (
                      <>
                        <span
                          className="absolute top-5 border-t-2 border-dashed border-warning-strong opacity-60"
                          style={{
                            left: Math.min(left, getLeft(original)),
                            width: Math.abs(left - getLeft(original)),
                          }}
                        />
                        <span
                          className="absolute top-3.5 -translate-x-1/2 opacity-40"
                          style={{ left: getLeft(original) }}
                          title={localText("{name}, originally {date}", {
                            name: milestone.name,
                            date: renderFormattedDate(original) ?? "",
                          })}
                        >
                          <StateDiamond state="open" />
                        </span>
                      </>
                    )}
                    {milestone.buffer && (
                      <span
                        className={cn(
                          "absolute top-[14px] h-3 rounded-xs border border-current opacity-60",
                          BUFFER_COLORS[getBufferLevel(milestone.buffer)]
                        )}
                        style={{
                          left: getLeft(milestone.buffer.start_date),
                          width: Math.max(0, left - getLeft(milestone.buffer.start_date)),
                          backgroundImage: "repeating-linear-gradient(135deg, currentColor 0 1px, transparent 1px 5px)",
                        }}
                        title={describeDeliveryBuffer(milestone.buffer)}
                      />
                    )}
                    {end_date && (
                      <span
                        className="absolute top-[18px] h-1 rounded-sm bg-accent-primary opacity-40"
                        style={{ left, width: getLeft(end_date) - left }}
                      />
                    )}
                    <span
                      className="absolute w-px bg-layer-3"
                      style={{ left, top: 24, height: LABEL_TOP - 24 + labels[index].row * LABEL_HEIGHT + 4 }}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-hidden="true"
                      className="absolute top-3.5 z-[3] -translate-x-1/2"
                      style={{ left }}
                      title={getSummary(milestone)}
                      onClick={() => onSelect(milestone.id)}
                    >
                      <StateDiamond state={milestone.state} />
                    </button>
                    <button
                      type="button"
                      className="absolute z-[2] rounded-sm border border-subtle bg-surface-1 px-1.5 py-0.5 text-left text-11 hover:bg-layer-1"
                      style={{
                        left: labels[index].left,
                        top: LABEL_TOP + labels[index].row * LABEL_HEIGHT,
                        width: LABEL_WIDTH,
                      }}
                      title={getSummary(milestone)}
                      onClick={() => onSelect(milestone.id)}
                    >
                      <span className="flex items-center gap-1 text-12 font-medium">
                        <MilestoneKindIcon kind={milestone.kind} size={12} />
                        <span className="truncate">{milestone.name}</span>
                      </span>
                      <span
                        className={cn("block truncate", {
                          "text-tertiary": milestone.state === "open" || milestone.state === "reached",
                          "text-warning-primary": milestone.state === "at_risk",
                          "text-danger-primary": milestone.state === "overdue",
                        })}
                      >
                        {renderFormattedDate(target_date)} {getWeekLabel(milestone)}
                      </span>
                    </button>
                  </div>
                );
              })}
          </div>
        </TimeAxis>
      </div>
    </div>
  );
}

function MilestoneRow({
  workspaceSlug,
  milestone,
  onSelect,
}: {
  workspaceSlug: string;
  milestone: TWorkspaceMilestone;
  onSelect: (id: string) => void;
}) {
  const { state, issues, reasons, reason_count, original_target_date: original, target_date } = milestone;
  const shift = getDaysBetween(original, target_date);
  const done = issues.filter((issue) => issue.is_done).length;
  return (
    <li className="flex flex-wrap items-start gap-x-6 gap-y-2 px-5 py-3 text-13 md:flex-nowrap">
      <div className="min-w-0 flex-1 basis-64">
        <button
          type="button"
          className="flex max-w-full items-center gap-2 text-left font-medium hover:text-accent-primary"
          onClick={() => onSelect(milestone.id)}
        >
          <MilestoneKindIcon kind={milestone.kind} size={15} />
          <span className="truncate">{milestone.name}</span>
        </button>
        {reasons.length > 0 && (
          <ul
            className={cn("mt-1 space-y-0.5 pl-[23px] text-12", {
              "text-warning-primary": state === "at_risk",
              "text-secondary": state !== "at_risk",
            })}
          >
            {reasons.map((reason) => (
              <li key={`${reason.kind}:${reason.issue.id}:${reason.waits_for?.id}`}>
                <Link
                  className="hover:underline"
                  to={`/${workspaceSlug}/projects/${reason.issue.project_id}/issues/${reason.issue.id}/`}
                >
                  {describeReason(reason)}
                </Link>
              </li>
            ))}
            {reason_count > reasons.length && (
              <li>{localText("and {count} more", { count: reason_count - reasons.length })}</li>
            )}
          </ul>
        )}
        {milestone.buffer && (
          <p className={cn("mt-1 pl-[23px] text-12", BUFFER_COLORS[getBufferLevel(milestone.buffer)])}>
            {describeDeliveryBuffer(milestone.buffer)}
          </p>
        )}
        <p className="mt-1 truncate pl-[23px] text-12 text-tertiary">
          {issues.length === 0
            ? localText("No tasks are linked, so nobody is warned when it is at risk.")
            : issues.length === 1
              ? `${issues[0].name}${done ? ` · ${localText("done")}` : ""}`
              : localText("{done} of {count} linked tasks done", { done, count: issues.length })}
        </p>
      </div>
      <div className="w-56 shrink-0">
        <span className="tabular-nums">{getPeriodLabel(milestone)}</span>{" "}
        <span className="text-tertiary">{getWeekLabel(milestone)}</span>
        {shift !== 0 && (
          <span className="block text-12 text-tertiary">
            {localText("originally {date}", { date: renderFormattedDate(original) ?? "" })}
          </span>
        )}
      </div>
      <div className="w-44 shrink-0">
        <StateLabel state={state} />
        {state !== "reached" && (
          <span className="block text-12 text-tertiary">{getCountdown(milestone, toLocalISODate(new Date()))}</span>
        )}
      </div>
      <span className="w-32 shrink-0 truncate text-secondary">{milestone.owner_name}</span>
    </li>
  );
}
