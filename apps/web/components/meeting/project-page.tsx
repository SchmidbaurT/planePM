/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { Link } from "react-router";
import { localText, useTranslation } from "@plane/i18n";
import type { TMeetingProject } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { planningInputClass } from "@/components/project/view-controls";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { HealthIcon } from "@/components/portfolio/project-summary";
import { describePlanChange } from "@/helpers/customer-plan";
import { getLevelName, getProgressStep } from "@/helpers/meeting";
import { usePhase } from "@/hooks/store/use-phase";
import { meetingService } from "@/services/meeting.service";
import { Decisions } from "./decisions";
import { Nothing, Problems, Section, showPeriod, Subject } from "./parts";
import { Topics } from "./topics";
import type { TSave } from "./use-meeting";

type Props = { workspaceSlug: string; project: TMeetingProject; save: TSave; isReadOnly: boolean };

/** One project in the meeting: what is wrong, what is new, what was decided, what comes next */
export const MeetingProjectPage = observer(function MeetingProjectPage(props: Props) {
  const { workspaceSlug, project, save, isReadOnly } = props;
  const { getPhaseById } = usePhase();
  const phase = getPhaseById(project.current_phase_id);
  const buffer = project.delivery?.buffer;
  const isRed = project.problems.some(({ is_red }) => is_red);
  const facts = [
    { label: localText("Current phase"), value: project.phase_name },
    { label: localText("Progress"), value: project.progress === null ? "" : `${project.progress} %` },
    { label: localText("Delivery date"), value: project.delivery && renderFormattedDate(project.delivery.date) },
    {
      label: localText("Buffer"),
      value:
        buffer &&
        buffer.used !== null &&
        localText("{left} of {days} days", { left: buffer.days - buffer.used, days: buffer.days }),
    },
    { label: localText("Project lead"), value: project.lead_name },
  ].filter(({ value }) => value);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2.5 text-20 font-semibold">
            <HealthIcon health={project.health} size={20} />
            <span className="min-w-0 break-words">{project.name}</span>
          </h1>
          <p className="mt-1 text-13 text-secondary">
            {[getLevelName(project.health.level), project.customer_name, project.project_number]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>
        <Link
          to={`/${workspaceSlug}/projects/${project.id}/plan`}
          className="rounded border border-subtle px-3 py-1.5 text-13 hover:bg-layer-1"
        >
          {localText("Open the project plan")}
        </Link>
      </div>
      <dl className="flex flex-wrap gap-x-10 gap-y-3 rounded-lg border border-subtle bg-surface-1 px-4 py-3">
        {facts.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-12 text-tertiary">{label}</dt>
            <dd className="mt-0.5 flex items-center gap-2 text-14 font-medium">
              {label === localText("Current phase") && phase && <PhaseBadge phase={phase} />}
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-5 xl:grid-cols-5">
        <div className="space-y-5 xl:col-span-3">
          <Section title={localText("This has to be talked about")} isUrgent={isRed}>
            {project.problems.length === 0 ? (
              <Nothing>{localText("Everything is on schedule")}</Nothing>
            ) : (
              <Problems workspaceSlug={workspaceSlug} project={project} />
            )}
          </Section>
          <Decisions {...{ workspaceSlug, project, save, isReadOnly }} />
          <Note key={project.id} {...{ workspaceSlug, project, save, isReadOnly }} />
        </div>
        <div className="space-y-5 xl:col-span-2">
          <Changes project={project} />
          <Topics {...{ workspaceSlug, save, isReadOnly }} projectId={project.id} topics={project.topics} />
          <Gaps workspaceSlug={workspaceSlug} project={project} />
          <Upcoming workspaceSlug={workspaceSlug} project={project} />
        </div>
      </div>
    </div>
  );
});

function Changes({ project }: { project: TMeetingProject }) {
  const { changes, progress } = project;
  if (!changes) return null;
  const step = getProgressStep(project);
  const lines = [
    ...(changes.is_new ? [localText("The project is new.")] : []),
    ...changes.dates.map(describePlanChange),
    ...(step === 0
      ? []
      : [
          localText("Progress: {before} %, now {after} %", {
            before: changes.progress_before ?? 0,
            after: progress ?? 0,
          }),
        ]),
    ...(changes.reached.length > 0 ? [localText("Reached: {names}", { names: changes.reached.join(", ") })] : []),
    ...(changes.finished.length > 0 ? [localText("Done: {names}", { names: changes.finished.join(", ") })] : []),
  ];
  return (
    <Section title={localText("Since the last meeting")}>
      {lines.length === 0 ? (
        <Nothing>{localText("Nothing has changed.")}</Nothing>
      ) : (
        <ul className="divide-y divide-subtle text-13">
          {lines.map((line) => (
            <li key={line} className="px-4 py-2 break-words">
              {line}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Gaps({ workspaceSlug, project }: { workspaceSlug: string; project: TMeetingProject }) {
  const { without_people, without_dates, is_delivery_missing } = project.gaps;
  if (!is_delivery_missing && without_people.length === 0 && without_dates.length === 0) return null;
  const lists = [
    { label: localText("Starts soon, but nobody is responsible"), tasks: without_people },
    { label: localText("Without any date"), tasks: without_dates },
  ].filter(({ tasks }) => tasks.length > 0);
  return (
    <Section title={localText("Missing in the plan")}>
      <ul className="divide-y divide-subtle text-13">
        {is_delivery_missing && <li className="px-4 py-2">{localText("There is no milestone for the delivery.")}</li>}
        {lists.map(({ label, tasks }) => (
          <li key={label} className="px-4 py-2">
            <span className="block text-12 text-tertiary">{label}</span>
            {tasks.map((task) => (
              <Subject
                key={task.issue_id}
                workspaceSlug={workspaceSlug}
                projectId={project.id}
                target={task}
                className="block"
              >
                {task.name}
              </Subject>
            ))}
          </li>
        ))}
      </ul>
    </Section>
  );
}

const Upcoming = observer(function Upcoming({
  workspaceSlug,
  project,
}: {
  workspaceSlug: string;
  project: TMeetingProject;
}) {
  const { getPhaseById } = usePhase();
  return (
    <Section title={localText("The next 14 days")}>
      {project.upcoming.length === 0 && <Nothing>{localText("Nothing starts and nothing is due.")}</Nothing>}
      <ul className="divide-y divide-subtle">
        {project.upcoming.map((event) => {
          const phase = getPhaseById(event.phase_id ?? null);
          return (
            <li
              key={`${event.kind}-${event.issue_id ?? event.milestone_id}`}
              className="flex items-start gap-3 px-4 py-2 text-13"
            >
              <span className="min-w-0 flex-1">
                <Subject
                  workspaceSlug={workspaceSlug}
                  projectId={project.id}
                  target={event}
                  className={cn({ "font-medium": event.kind === "milestone" })}
                >
                  {event.kind === "external_returns"
                    ? localText("{name} comes back", { name: event.name })
                    : event.name}
                </Subject>
                <span className="block truncate text-12 text-tertiary">
                  {event.supplier || event.people.join(", ")}
                </span>
              </span>
              {phase && <PhaseBadge phase={phase} className="mt-0.5" />}
              <span className="shrink-0 text-right text-12 leading-5 text-secondary tabular-nums">
                {showPeriod(event.date, event.end_date)}
              </span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
});

/** Free text, saved as soon as someone stops writing. What another person writes appears while nobody types here. */
function Note({ workspaceSlug, project, save, isReadOnly }: Props) {
  const { t } = useTranslation();
  const [text, setText] = useState<string>();
  const [state, setState] = useState<"saved" | "saving">();
  const pending = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shown = text ?? project.note;

  const store = async () => {
    clearTimeout(timer.current);
    const note = pending.current;
    if (note === undefined) return;
    pending.current = undefined;
    setState("saving");
    const isSaved = await save(() => meetingService.saveProject(workspaceSlug, project.id, { note }));
    setState(isSaved ? "saved" : undefined);
    // While it could not be saved, what was written stays here
    if (isSaved && pending.current === undefined) setText(undefined);
  };
  const latest = useRef(store);
  latest.current = store;
  // Going on to the next project must not lose the last words
  useEffect(() => () => void latest.current(), []);

  const change = (value: string) => {
    setText(value);
    setState(undefined);
    pending.current = value;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void latest.current(), 1200);
  };

  return (
    <Section
      title={localText("Notes")}
      note={
        state === "saving"
          ? t("saving")
          : state === "saved"
            ? localText("Saved")
            : project.note_by && localText("Last changed by {name}", { name: project.note_by })
      }
    >
      <div className="px-4 py-3">
        {isReadOnly ? (
          <p className="text-13 break-words whitespace-pre-wrap">{project.note || localText("There were none.")}</p>
        ) : (
          <textarea
            className={cn(planningInputClass, "min-h-24 resize-y")}
            maxLength={4000}
            aria-label={localText("Notes")}
            placeholder={localText("How does it look? The project lead can write it down before the meeting.")}
            value={shown}
            onChange={(event) => change(event.target.value)}
            onBlur={() => void store()}
          />
        )}
      </div>
    </Section>
  );
}
