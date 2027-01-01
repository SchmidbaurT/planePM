/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { FormEvent } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { CheckCircle2, Circle } from "lucide-react";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText, useTranslation } from "@plane/i18n";
import type { TMeetingDecision, TMeetingProject } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { planningInputClass } from "@/components/project/view-controls";
import { toLocalISODate } from "@/helpers/deadline";
import { useMember } from "@/hooks/store/use-member";
import { useUserPermissions } from "@/hooks/store/user";
import { IssueService } from "@/services/issue/issue.service";
import { meetingService } from "@/services/meeting.service";
import { nobody, Nothing, Section, Subject } from "./parts";
import type { TSave } from "./use-meeting";

const issueService = new IssueService();

type Props = { workspaceSlug: string; project: TMeetingProject; save: TSave; isReadOnly: boolean };

/** Who does what until when. Every decision is a task of the project, so that nobody has to look in two places. */
export const Decisions = observer(function Decisions({ workspaceSlug, project, save, isReadOnly }: Props) {
  const { allowPermissions } = useUserPermissions();
  const isEditable =
    !isReadOnly &&
    allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspaceSlug,
      project.id
    );
  return (
    <Section title={localText("Decisions")}>
      {project.decisions.length === 0 && <Nothing>{localText("Nothing has been decided yet.")}</Nothing>}
      <ul className="divide-y divide-subtle">
        {project.decisions.map((decision) => (
          <Decision key={decision.issue_id} {...{ workspaceSlug, decision }} projectId={project.id} />
        ))}
      </ul>
      {isEditable && <NewDecision key={project.id} {...{ workspaceSlug, save }} projectId={project.id} />}
    </Section>
  );
});

function Decision({
  workspaceSlug,
  projectId,
  decision,
}: {
  workspaceSlug: string;
  projectId: string;
  decision: TMeetingDecision;
}) {
  const { is_done, is_overdue, is_new, decided_on, date } = decision;
  return (
    <li className="flex items-start gap-3 px-4 py-2 text-13">
      {is_done ? (
        <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-success-primary" aria-label={localText("Done")} />
      ) : (
        <Circle
          size={15}
          className={cn("mt-0.5 shrink-0", { "text-danger-primary": is_overdue, "text-tertiary": !is_overdue })}
          aria-label={localText("Still open")}
        />
      )}
      <span className="min-w-0 flex-1">
        <Subject
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          target={decision}
          className={cn({ "text-tertiary line-through": is_done })}
        >
          {decision.name}
        </Subject>
        <span className="block text-12 text-tertiary">
          {is_new || !decided_on
            ? localText("Decided today")
            : localText("Decided on {date}", { date: renderFormattedDate(decided_on) ?? "" })}
        </span>
      </span>
      <span className="shrink-0 text-right text-12 leading-5 text-secondary">
        {decision.people.join(", ") || nobody()}
        {date && (
          <span className={cn("block", { "font-medium text-danger-primary": is_overdue })}>
            {renderFormattedDate(date)}
          </span>
        )}
      </span>
    </li>
  );
}

const NewDecision = observer(function NewDecision({
  workspaceSlug,
  projectId,
  save,
}: {
  workspaceSlug: string;
  projectId: string;
  save: TSave;
}) {
  const { t } = useTranslation();
  const { project: members, getUserDetails } = useMember();
  useSWR(["milestone-members", workspaceSlug, projectId], () => members.fetchProjectMembers(workspaceSlug, projectId));
  const [name, setName] = useState("");
  const [person, setPerson] = useState("");
  const [day, setDay] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const today = toLocalISODate(new Date());
  // Without these two nobody does it
  const isComplete = !!name.trim() && !!person && !!day;

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!isComplete) return;
    setIsSaving(true);
    const isSaved = await save(async () => {
      const issue = await issueService.createIssue(workspaceSlug, projectId, {
        name: name.trim(),
        assignee_ids: [person],
        start_date: day < today ? day : today,
        target_date: day,
      });
      await meetingService.addDecision(workspaceSlug, issue.id);
    });
    if (isSaved) {
      setName("");
      setDay("");
    }
    setIsSaving(false);
  };

  return (
    <form className="flex flex-wrap gap-2 border-t border-subtle px-4 py-2.5" onSubmit={(event) => void add(event)}>
      <input
        type="text"
        className={cn(planningInputClass, "basis-full")}
        maxLength={255}
        aria-label={localText("What is to be done?")}
        placeholder={localText("What is to be done?")}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <select
        className={cn(planningInputClass, "min-w-32 flex-1")}
        aria-label={localText("Who?")}
        value={person}
        onChange={(event) => setPerson(event.target.value)}
      >
        <option value="">{localText("Who?")}</option>
        {(members.getProjectMemberIds(projectId, false) ?? []).map((id) => {
          const user = getUserDetails(id);
          return (
            <option key={id} value={id}>
              {`${user?.first_name ?? ""} ${user?.last_name ?? ""}`.trim() || user?.display_name}
            </option>
          );
        })}
      </select>
      <input
        type="date"
        className={cn(planningInputClass, "w-36 flex-none")}
        aria-label={localText("Until when?")}
        title={localText("Until when?")}
        value={day}
        onChange={(event) => setDay(event.target.value)}
      />
      <button
        type="submit"
        className="shrink-0 rounded border border-subtle px-3 text-13 hover:bg-layer-1 disabled:opacity-50"
        disabled={!isComplete || isSaving}
        title={localText("This becomes a task of the project")}
      >
        {t("add")}
      </button>
    </form>
  );
});
