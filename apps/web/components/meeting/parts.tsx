/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { observer } from "mobx-react";
import { Link } from "react-router";
import { localText } from "@plane/i18n";
import type { TMeetingProblem, TMeetingProject } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { describeProblem, getProblemLabel } from "@/helpers/meeting";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { usePhase } from "@/hooks/store/use-phase";

export function Section({
  title,
  note,
  children,
  isUrgent,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
  isUrgent?: boolean;
}) {
  return (
    <section
      className={cn("rounded-lg border bg-surface-1", {
        "border-danger-strong": isUrgent,
        "border-subtle": !isUrgent,
      })}
    >
      <div className="flex items-center justify-between gap-3 border-b border-subtle px-4 py-2.5">
        <h2 className="text-14 font-medium">{title}</h2>
        {note && <span className="text-12 text-secondary">{note}</span>}
      </div>
      {children}
    </section>
  );
}

export const Nothing = ({ children }: { children: ReactNode }) => (
  <p className="px-4 py-3 text-13 text-secondary">{children}</p>
);

type TTarget = { issue_id?: string; milestone_id?: string };

/** Opens a task at the side, so that the meeting stays on the screen, and a milestone on its own page */
export const Subject = observer(function Subject({
  workspaceSlug,
  projectId,
  target,
  children,
  className,
}: {
  workspaceSlug: string;
  projectId: string;
  target: TTarget;
  children: ReactNode;
  className?: string;
}) {
  const { setPeekIssue } = useIssueDetail();
  const style = cn("min-w-0 text-left break-words hover:text-accent-primary hover:underline", className);
  if (target.milestone_id)
    return (
      <Link
        to={`/${workspaceSlug}/projects/${projectId}/milestones/?milestone=${target.milestone_id}`}
        className={style}
      >
        {children}
      </Link>
    );
  return (
    <button
      type="button"
      className={style}
      onClick={() => target.issue_id && setPeekIssue({ workspaceSlug, projectId, issueId: target.issue_id })}
    >
      {children}
    </button>
  );
});

export const Problems = observer(function Problems({
  workspaceSlug,
  project,
  problems = project.problems,
}: {
  workspaceSlug: string;
  project: TMeetingProject;
  problems?: TMeetingProblem[];
}) {
  const { getPhaseById } = usePhase();
  return (
    <ul className="divide-y divide-subtle">
      {problems.map((problem) => {
        const phase = getPhaseById(problem.phase_id ?? null);
        return (
          <li
            key={`${problem.kind}-${problem.issue_id ?? problem.milestone_id}-${problem.follower?.name ?? ""}`}
            className="flex items-start gap-3 px-4 py-2 text-13"
          >
            <span
              className={cn("mt-1.5 size-2 shrink-0 rounded-full", {
                "bg-danger-primary": problem.is_red,
                "bg-warning-primary": !problem.is_red,
              })}
            />
            <span className="min-w-0 flex-1">
              <Subject
                workspaceSlug={workspaceSlug}
                projectId={project.id}
                target={problem}
                className={cn({ "font-medium text-danger-primary": problem.is_red })}
              >
                {describeProblem(problem)}
              </Subject>
              <span className="block text-12 text-tertiary">
                {[getProblemLabel(problem.kind), ...problem.people].join(", ")}
              </span>
            </span>
            {phase && <PhaseBadge phase={phase} className="mt-0.5" />}
          </li>
        );
      })}
    </ul>
  );
});

export const showPeriod = (date: string, end?: string | null) =>
  [date, end && end !== date ? end : null]
    .filter(Boolean)
    .map((day) => renderFormattedDate(day!))
    .join(" – ");

export const nobody = () => localText("Nobody yet");
