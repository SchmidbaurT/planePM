/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useSearchParams } from "react-router";
import { CheckCircle2, ClipboardList, FileText, LayoutList } from "lucide-react";
import { Button } from "@makeplane/propel/components/button";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { Header } from "@plane/blocks/layout";
import { setToast } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import { EIssuesStoreType } from "@plane/types";
import type { TMeeting, TMeetingProject } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { PageHead } from "@/components/core/page-title";
import { IssuePeekOverview } from "@/components/issues/peek-overview";
import { HealthIcon } from "@/components/portfolio/project-summary";
import { planningInputClass } from "@/components/project/view-controls";
import { getWeekName, isQuiet } from "@/helpers/meeting";
import { IssuesStoreContext } from "@/hooks/use-issue-layout-store";
import { meetingService } from "@/services/meeting.service";
import { MeetingOverview } from "./overview";
import { MeetingProjectPage } from "./project-page";
import { useMeeting } from "./use-meeting";

/** The weekly meeting: first everything at a glance, then project by project, the most critical one first. */
export const MeetingRoot = observer(function MeetingRoot({ workspaceSlug }: { workspaceSlug: string }) {
  const { t } = useTranslation();
  // In the address, so that a link leads a colleague to the same place
  const [params, setParams] = useSearchParams();
  const meetingId = params.get("meeting");
  const projectId = params.get("project");
  const { meeting, error, closed, save, reload, reloadClosed } = useMeeting(workspaceSlug, meetingId);
  const [isClosing, setIsClosing] = useState(false);
  const [isReopening, setIsReopening] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const show = (project?: string | null, other: string | null = meetingId) => {
    const next = new URLSearchParams();
    if (other) next.set("meeting", other);
    if (project) next.set("project", project);
    setParams(next);
    document.querySelector("#meeting-content")?.scrollTo({ top: 0 });
  };

  const projects = meeting?.projects ?? [];
  const index = projects.findIndex(({ id }) => id === projectId);
  const project = index === -1 ? undefined : projects[index];
  const isReadOnly = !!meetingId;
  const open = projects.filter(({ is_discussed }) => !is_discussed);
  const title = meeting ? getWeekName(meeting.meeting?.held_on ?? meeting.today) : "";

  const run = async (action: () => Promise<void>, failure: string) => {
    setIsBusy(true);
    try {
      await action();
    } catch {
      setToast({ type: "error", title: t("error"), message: failure });
    } finally {
      setIsBusy(false);
      setIsClosing(false);
      setIsReopening(false);
    }
  };
  const close = () =>
    run(async () => {
      const { id } = await meetingService.close(workspaceSlug);
      await Promise.all([reload(), reloadClosed()]);
      show(null, id);
      setToast({
        type: "success",
        title: localText("The meeting is closed"),
        message: localText("The minutes are ready. Everything from now on is for the next meeting."),
      });
    }, localText("The meeting could not be closed. Please reload the page and try again."));
  const reopen = () =>
    run(async () => {
      if (!meetingId) return;
      await meetingService.reopen(workspaceSlug, meetingId);
      // The minutes are gone, so leave them before anything is loaded again
      show(null, null);
      await reloadClosed();
    }, localText("Something has already been written down for the next meeting, so this one stays closed."));
  const goOn = async (current: TMeetingProject) => {
    if (!current.is_discussed)
      await save(() => meetingService.saveProject(workspaceSlug, current.id, { is_discussed: true }));
    show(projects[index + 1]?.id);
  };

  return (
    <IssuesStoreContext.Provider value={EIssuesStoreType.PROJECT}>
      <PageHead title={t("planning.meeting")} />
      <AppHeader
        header={
          <Header>
            <Header.LeftItem>
              <Breadcrumbs>
                <Breadcrumbs.Item
                  component={
                    <BreadcrumbLink
                      label={[t("planning.meeting"), title].filter(Boolean).join(" ")}
                      icon={<ClipboardList size={16} />}
                      isLast
                    />
                  }
                  isLast
                />
              </Breadcrumbs>
            </Header.LeftItem>
            <Header.RightItem>
              {closed.length > 0 && (
                <select
                  className={cn(planningInputClass, "w-auto max-w-44 py-1.5")}
                  aria-label={localText("Choose a meeting")}
                  value={meetingId ?? ""}
                  onChange={(event) => show(null, event.target.value || null)}
                >
                  <option value="">{localText("Next meeting")}</option>
                  {closed.map(({ id, held_on }) => (
                    <option key={id} value={id}>
                      {localText("Minutes of {date}", { date: renderFormattedDate(held_on) ?? "" })}
                    </option>
                  ))}
                </select>
              )}
              <a
                href={meetingService.getPdfUrl(workspaceSlug, meetingId ?? undefined)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded border border-subtle px-3 py-1.5 text-13 font-medium hover:bg-layer-1"
                title={isReadOnly ? localText("The minutes as a PDF") : localText("All of this as a PDF to print")}
              >
                <FileText size={14} className="text-tertiary" />
                {localText("PDF")}
              </a>
              {!isReadOnly && meeting && (
                <Button
                  variant="primary"
                  size="md"
                  stretch="auto"
                  label={localText("Close this one")}
                  onClick={() => setIsClosing(true)}
                />
              )}
            </Header.RightItem>
          </Header>
        }
      />
      <ContentWrapper>
        {error && !meeting ? (
          <p role="alert" className="p-5 text-13 text-danger-primary">
            {t("planning.error")}
          </p>
        ) : !meeting ? (
          <p role="status" className="p-5 text-13 text-secondary">
            {t("loading")}
          </p>
        ) : (
          <div className="flex h-full min-h-0">
            <ProjectList projects={projects} selectedId={project?.id} onSelect={show} isReadOnly={isReadOnly} />
            <div className="flex min-w-0 flex-1 flex-col">
              <div id="meeting-content" className="min-h-0 flex-1 overflow-y-auto bg-canvas p-5">
                {meeting.meeting && (
                  <ClosedNote
                    meeting={meeting}
                    isLast={closed[0]?.id === meetingId}
                    onReopen={() => setIsReopening(true)}
                  />
                )}
                {project ? (
                  <MeetingProjectPage {...{ workspaceSlug, project, save, isReadOnly }} />
                ) : (
                  <>
                    {!isReadOnly && (
                      <Participants
                        value={meeting.participants}
                        last={meeting.last?.held_on}
                        onSave={(value) => save(() => meetingService.saveParticipants(workspaceSlug, value))}
                      />
                    )}
                    <MeetingOverview {...{ workspaceSlug, meeting, save, isReadOnly }} onSelect={show} />
                  </>
                )}
              </div>
              {projects.length > 0 && (
                <div className="flex shrink-0 items-center justify-between gap-3 border-t border-subtle bg-surface-1 px-5 py-2.5 text-13">
                  <span className="text-secondary">
                    {project
                      ? localText("Project {number} of {total}", { number: index + 1, total: projects.length })
                      : !isReadOnly &&
                        localText("{done} of {total} projects discussed", {
                          done: projects.length - open.length,
                          total: projects.length,
                        })}
                  </span>
                  <div className="flex items-center gap-2">
                    {project ? (
                      <>
                        <Button
                          variant="secondary"
                          size="md"
                          stretch="auto"
                          label={t("common.back")}
                          onClick={() => show(projects[index - 1]?.id)}
                        />
                        <Button
                          variant={isReadOnly ? "secondary" : "primary"}
                          size="md"
                          stretch="auto"
                          label={getNextLabel(isReadOnly, index === projects.length - 1)}
                          onClick={() => (isReadOnly ? show(projects[index + 1]?.id) : void goOn(project))}
                        />
                      </>
                    ) : (
                      <Button
                        variant="secondary"
                        size="md"
                        stretch="auto"
                        label={localText("Go through the projects")}
                        onClick={() => show((isReadOnly ? projects[0] : (open[0] ?? projects[0])).id)}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </ContentWrapper>
      <IssuePeekOverview />
      <ConfirmDialog
        isOpen={isClosing}
        handleClose={() => setIsClosing(false)}
        handleSubmit={() => void close()}
        isSubmitting={isBusy}
        title={localText("Close the meeting")}
        content={
          open.length > 0
            ? localText(
                "{count} projects have not been discussed yet: {names}. Their points come up again next time.",
                {
                  count: open.length,
                  names: open.map(({ name }) => name).join(", "),
                }
              )
            : localText("All projects have been discussed. The minutes are written and never change afterwards.")
        }
        primaryButtonText={{ default: localText("Close the meeting"), loading: t("saving") }}
        secondaryButtonText={t("cancel")}
        variant="primary"
      />
      <ConfirmDialog
        isOpen={isReopening}
        handleClose={() => setIsReopening(false)}
        handleSubmit={() => void reopen()}
        isSubmitting={isBusy}
        title={localText("Open the meeting again")}
        content={localText("These minutes are discarded, and the meeting goes on where it was.")}
        primaryButtonText={{ default: localText("Open again"), loading: t("saving") }}
        secondaryButtonText={t("cancel")}
        variant="primary"
      />
    </IssuesStoreContext.Provider>
  );
});

const getNextLabel = (isReadOnly: boolean, isLast: boolean) => {
  if (isReadOnly) return isLast ? localText("To the overview") : localText("Next project");
  return isLast ? localText("Discussed, to the overview") : localText("Discussed, next project");
};

function ProjectList({
  projects,
  selectedId,
  onSelect,
  isReadOnly,
}: {
  projects: TMeetingProject[];
  selectedId?: string;
  onSelect: (projectId?: string) => void;
  isReadOnly: boolean;
}) {
  const row = (isActive: boolean) =>
    cn("flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-13", {
      "bg-layer-2 font-medium": isActive,
      "hover:bg-layer-1": !isActive,
    });
  const groups = [
    { title: localText("To talk about"), projects: projects.filter((project) => !isQuiet(project)) },
    { title: localText("Without anything special"), projects: projects.filter(isQuiet) },
  ].filter((group) => group.projects.length > 0);
  return (
    <nav
      className={cn("hidden w-64 shrink-0 overflow-y-auto border-r border-subtle bg-surface-1 p-3", {
        "lg:block": !!selectedId,
        // The table next to it has the same projects and needs the room
        "min-[1400px]:block": !selectedId,
      })}
      aria-label={localText("Projects of the meeting")}
    >
      <button type="button" className={row(!selectedId)} onClick={() => onSelect()}>
        <LayoutList size={15} className="shrink-0 text-tertiary" />
        {localText("At a glance")}
      </button>
      {groups.map((group) => (
        <div key={group.title} className="mt-4">
          <p className="px-2.5 pb-1 text-12 text-tertiary">{group.title}</p>
          {group.projects.map((project) => (
            <button
              key={project.id}
              type="button"
              className={row(project.id === selectedId)}
              aria-current={project.id === selectedId ? "page" : undefined}
              onClick={() => onSelect(project.id)}
            >
              <HealthIcon health={project.health} />
              <span className="min-w-0 flex-1 truncate" title={project.name}>
                {project.name}
              </span>
              {project.is_discussed && !isReadOnly ? (
                <CheckCircle2 size={14} className="shrink-0 text-success-primary" aria-label={localText("Discussed")} />
              ) : (
                project.problems.length > 0 && (
                  <span className="shrink-0 text-12 text-tertiary tabular-nums">{project.problems.length}</span>
                )
              )}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}

function Participants({
  value,
  last,
  onSave,
}: {
  value: string;
  last?: string;
  onSave: (value: string) => Promise<boolean>;
}) {
  const [text, setText] = useState<string>();
  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-13">
      <label className="flex min-w-64 flex-1 items-center gap-2">
        <span className="shrink-0 text-secondary">{localText("Participants")}</span>
        <input
          type="text"
          className={planningInputClass}
          maxLength={500}
          placeholder={localText("Who is there?")}
          value={text ?? value}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => {
            if (text === undefined || text === value) return;
            void onSave(text).then((isSaved) => isSaved && setText(undefined));
          }}
        />
      </label>
      <span className="shrink-0 text-secondary">
        {last
          ? localText("Last meeting: {date}", { date: renderFormattedDate(last) ?? "" })
          : localText("This is the first meeting. From the next one on you see what has changed.")}
      </span>
    </div>
  );
}

function ClosedNote({ meeting, isLast, onReopen }: { meeting: TMeeting; isLast: boolean; onReopen: () => void }) {
  if (!meeting.meeting) return null;
  const { held_on, closed_by_name, participants } = meeting.meeting;
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-subtle bg-layer-1 px-4 py-2.5 text-13">
      <p>
        {localText("Minutes of {date}, closed by {name}.", {
          date: renderFormattedDate(held_on) ?? "",
          name: closed_by_name,
        })}
        {participants && (
          <span className="text-secondary"> {localText("Participants: {names}", { names: participants })}</span>
        )}
      </p>
      {isLast && (
        <button type="button" className="shrink-0 text-12 text-secondary hover:text-primary" onClick={onReopen}>
          {localText("Closed by mistake?")}
        </button>
      )}
    </div>
  );
}
