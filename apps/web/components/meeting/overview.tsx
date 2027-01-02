/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { sortBy } from "lodash-es";
import { CheckCircle2, PackageCheck } from "lucide-react";
import { localText } from "@plane/i18n";
import type { TMeeting, TMeetingProject } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { MilestoneKindIcon } from "@/components/gantt-chart/deadlines";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { HealthIcon } from "@/components/portfolio/project-summary";
import { countAll, getFormerDelivery, getProgressStep } from "@/helpers/meeting";
import { usePhase } from "@/hooks/store/use-phase";
import { Nothing, Problems, Section, showPeriod, Subject } from "./parts";
import { Topics } from "./topics";
import type { TSave } from "./use-meeting";

/** More than these are only on the page of the project */
const SHOWN = 5;

type Props = {
  workspaceSlug: string;
  meeting: TMeeting;
  onSelect: (projectId: string) => void;
  save: TSave;
  isReadOnly: boolean;
};

/** Where everything stands, on one page: the numbers, all projects, and every topic that is critical */
export const MeetingOverview = observer(function MeetingOverview(props: Props) {
  const { workspaceSlug, meeting, onSelect, save, isReadOnly } = props;
  const { projects, topics } = meeting;
  const counts = countAll(meeting);
  const critical = projects.filter(({ problems }) => problems.length > 0);
  const dates = sortBy(
    projects.flatMap((project) =>
      project.upcoming.filter(({ kind }) => kind !== "task_starts").map((event) => ({ event, project }))
    ),
    ({ event }) => event.date
  );
  const numbers = [
    { label: localText("Critical projects"), value: counts.critical, isUrgent: counts.critical > 0 },
    { label: localText("Projects to watch"), value: counts.warnings },
    { label: localText("Points to talk about"), value: counts.problems },
    {
      label: counts.lateDecisions
        ? localText("Open decisions, {count} overdue", { count: counts.lateDecisions })
        : localText("Open decisions"),
      value: counts.decisions,
      isUrgent: counts.lateDecisions > 0,
    },
    { label: localText("Open topics"), value: counts.topics },
  ];
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-subtle bg-layer-2 sm:grid-cols-3 lg:grid-cols-5">
        {numbers.map(({ label, value, isUrgent }) => (
          <div key={label} className="flex flex-col bg-surface-1 px-4 py-3">
            <dt className="order-2 text-12 text-secondary">{label}</dt>
            <dd className={cn("text-20 font-semibold tabular-nums", { "text-danger-primary": isUrgent })}>{value}</dd>
          </div>
        ))}
      </dl>
      <AllProjects projects={projects} onSelect={onSelect} />
      <div className="grid items-start gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Section title={localText("This has to be talked about")}>
            {critical.length === 0 && <Nothing>{localText("All projects are on schedule.")}</Nothing>}
            <div className="divide-y divide-subtle">
              {critical.map((project) => (
                <div key={project.id} className="py-1.5">
                  <div className="flex items-center gap-2 px-4 pt-1.5 text-13">
                    <HealthIcon health={project.health} />
                    <button
                      type="button"
                      className="font-medium hover:text-accent-primary hover:underline"
                      onClick={() => onSelect(project.id)}
                    >
                      {project.name}
                    </button>
                  </div>
                  <Problems
                    workspaceSlug={workspaceSlug}
                    project={project}
                    problems={project.problems.slice(0, SHOWN)}
                  />
                  {project.problems.length > SHOWN && (
                    <button
                      type="button"
                      className="px-4 py-1.5 text-12 text-accent-primary hover:underline"
                      onClick={() => onSelect(project.id)}
                    >
                      {localText("{count} more", { count: project.problems.length - SHOWN })}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </Section>
        </div>
        <div className="space-y-5">
          <Topics {...{ workspaceSlug, topics, save, isReadOnly }} projectId={null} />
          <Section title={localText("Dates of the next 14 days")}>
            {dates.length === 0 && <Nothing>{localText("No milestone and no external work is due.")}</Nothing>}
            <ul className="divide-y divide-subtle">
              {dates.map(({ event, project }) => (
                <li
                  key={`${event.kind}-${event.issue_id ?? event.milestone_id}`}
                  className="flex items-start gap-3 px-4 py-2 text-13"
                >
                  <span className="mt-0.5 w-4 shrink-0">
                    {event.milestone_kind ? (
                      <MilestoneKindIcon kind={event.milestone_kind} size={14} />
                    ) : (
                      <PackageCheck size={14} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <Subject workspaceSlug={workspaceSlug} projectId={project.id} target={event}>
                      {event.kind === "external_returns"
                        ? localText("{name} comes back", { name: event.name })
                        : event.name}
                    </Subject>
                    <span className="block truncate text-12 text-tertiary">
                      {[project.name, event.supplier].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-12 leading-5 text-secondary tabular-nums">
                    {showPeriod(event.date, event.end_date)}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
      {meeting.other_project_count > 0 && (
        <p className="text-12 text-secondary">
          {localText("Not shown: {count} projects you do not belong to.", { count: meeting.other_project_count })}
        </p>
      )}
    </div>
  );
});

const AllProjects = observer(function AllProjects({
  projects,
  onSelect,
}: {
  projects: TMeetingProject[];
  onSelect: (projectId: string) => void;
}) {
  const { getPhaseById } = usePhase();
  const cell = "px-3 py-2 align-top whitespace-nowrap";
  return (
    <Section title={localText("All projects")}>
      {projects.length === 0 && <Nothing>{localText("There are no open projects.")}</Nothing>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-13">
          <thead className="text-left text-12 text-tertiary">
            <tr className="border-b border-subtle">
              <th className="w-10 py-2 pl-4">
                <span className="sr-only">{localText("State")}</span>
              </th>
              <th className={cn(cell, "font-normal")}>{localText("Project")}</th>
              <th className={cn(cell, "font-normal text-right")}>{localText("To talk about")}</th>
              <th className={cn(cell, "font-normal")}>{localText("Current phase")}</th>
              <th className={cn(cell, "font-normal")}>{localText("Progress")}</th>
              <th className={cn(cell, "font-normal")}>{localText("Delivery date")}</th>
              <th className={cn(cell, "font-normal")}>{localText("Buffer")}</th>
              <th className={cn(cell, "font-normal pr-4 text-right")}>{localText("Discussed")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-subtle">
            {projects.map((project) => {
              const phase = getPhaseById(project.current_phase_id);
              const step = getProgressStep(project);
              const former = getFormerDelivery(project);
              const buffer = project.delivery?.buffer;
              return (
                <tr key={project.id} className="hover:bg-layer-1">
                  <td className="py-2 pl-4 align-top">
                    <HealthIcon health={project.health} />
                  </td>
                  <td className="w-full max-w-0 min-w-44 px-3 py-2 align-top">
                    <button
                      type="button"
                      title={project.name}
                      className="block max-w-full truncate text-left font-medium hover:text-accent-primary hover:underline"
                      onClick={() => onSelect(project.id)}
                    >
                      {project.name}
                    </button>
                    <span className="block truncate text-12 text-tertiary">
                      {[project.customer_name, project.project_number].filter(Boolean).join(", ")}
                    </span>
                  </td>
                  <td className={cn(cell, "text-right font-medium tabular-nums")}>{project.problems.length || ""}</td>
                  <td className={cell}>
                    <span className="flex items-center gap-2">
                      {phase && <PhaseBadge phase={phase} />}
                      {project.phase_name}
                    </span>
                  </td>
                  <td className={cn(cell, "tabular-nums")}>
                    {project.progress !== null && `${project.progress} %`}
                    {step !== 0 && (
                      <span
                        className={cn("ml-1.5 text-12", {
                          "text-success-primary": step > 0,
                          "text-danger-primary": step < 0,
                        })}
                        title={localText("Since the last meeting")}
                      >
                        {step > 0 ? `+${step}` : step}
                      </span>
                    )}
                  </td>
                  <td className={cn(cell, "tabular-nums")}>
                    {project.delivery ? (
                      renderFormattedDate(project.delivery.date)
                    ) : (
                      <span className="text-warning-primary">{localText("Missing")}</span>
                    )}
                    {former && (
                      <span className="block text-12 text-danger-primary">
                        {localText("was {date}", { date: renderFormattedDate(former) ?? "" })}
                      </span>
                    )}
                  </td>
                  <td
                    className={cn(cell, "tabular-nums", {
                      "text-danger-primary": !!buffer?.used && buffer.used >= buffer.days,
                      "text-warning-primary":
                        !!buffer?.used && buffer.used < buffer.days && buffer.used * 2 > buffer.days,
                    })}
                  >
                    {buffer && buffer.used !== null && `${buffer.days - buffer.used}/${buffer.days}`}
                  </td>
                  <td className={cn(cell, "pr-4 text-right")}>
                    {project.is_discussed && (
                      <CheckCircle2
                        size={15}
                        className="ml-auto text-success-primary"
                        aria-label={localText("Discussed")}
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Section>
  );
});
