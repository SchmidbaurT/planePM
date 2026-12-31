/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { createPortal } from "react-dom";
import { sortBy } from "lodash-es";
import { Link } from "react-router";
import { ArrowRight, ChevronDown, ChevronRight, X } from "lucide-react";
import { Button } from "@makeplane/propel/components/button";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText, useTranslation } from "@plane/i18n";
import type { TTimelineRelation } from "@plane/types";
import { cn, renderFormattedDate } from "@plane/utils";
import { getResourceConflict } from "@/helpers/planning";
import { RelationBuffer } from "@/components/schedule/relation-buffer";
import { describeBuffer } from "@/helpers/deadline";
import { describeRelationConflict, getRelationGroup } from "@/helpers/timeline-dependencies";
import type { TRelationGroup } from "@/helpers/timeline-dependencies";
import { useSchedule } from "@/hooks/store/use-schedule";
import { useUserPermissions } from "@/hooks/store/user";
import { IssueService } from "@/services/issue";

const issueService = new IssueService();

type Props = {
  workspace: string;
  relations: TTimelineRelation[];
  selectedId?: string;
  onSelect: (relation: TTimelineRelation) => void;
  onClose: () => void;
};

const describeRelation = (relation: TTimelineRelation) => {
  const dates = { from: renderFormattedDate(relation.source_date), to: renderFormattedDate(relation.target_date) };
  if (!dates.from || !dates.to) return localText("Dates are missing");
  if (relation.relation_type === "start_before")
    return localText("starts {from}, after that start {to}", { from: dates.from, to: dates.to });
  if (relation.relation_type === "finish_before")
    return localText("ends {from}, after that end {to}", { from: dates.from, to: dates.to });
  return localText("ends {from}, after that start {to}", { from: dates.from, to: dates.to });
};

/** All dependencies in one list, what needs attention first. */
export const DependencyPanel = observer(function DependencyPanel(props: Props) {
  const { workspace, relations, selectedId, onSelect, onClose } = props;
  const { t } = useTranslation();
  const { change } = useSchedule();
  const { allowPermissions } = useUserPermissions();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isDoneOpen, setIsDoneOpen] = useState(false);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => previousFocus?.focus?.();
  }, []);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      // A dialog that is open on top is closed first
      if (event.key === "Escape" && !document.querySelector('[role="dialog"]')) onClose();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose]);
  useEffect(() => {
    if (selectedId) document.getElementById(`dependency-${selectedId}`)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  const canEdit = (projectId: string) =>
    allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspace,
      projectId
    );
  const inGroup = (group: TRelationGroup) =>
    sortBy(
      relations.filter((relation) => getRelationGroup(relation) === group),
      (relation) => relation.target_date ?? "9999",
      (relation) => relation.source_date ?? "9999"
    );

  const run = async (action: () => Promise<unknown>) => {
    setIsBusy(true);
    try {
      await action();
    } catch (error) {
      setToast({
        type: "error",
        title: t("error"),
        message: getResourceConflict(error)
          ? t("planning.conflict")
          : localText("The change could not be saved. Please reload the page and try again."),
      });
    } finally {
      setIsBusy(false);
    }
  };
  // Nothing about the predecessor changes, so only what no longer fits after it is moved
  const solve = (relation: TTimelineRelation) =>
    run(() => change(workspace, relation.source_project_id, [{ id: relation.source_id }]));
  const convert = (projectId: string, ids: string[]) =>
    run(async () => {
      await issueService.convertBlockers(workspace, projectId, ids);
      setToast({
        type: "success",
        title: localText("Now planned as an order"),
        message: localText("The tasks are back in the state they had before."),
      });
    });

  const renderRow = (relation: TTimelineRelation, group: TRelationGroup) => {
    const isSelected = relation.id === selectedId;
    return (
      <li
        key={relation.id}
        id={`dependency-${relation.id}`}
        className={cn("px-5 py-2.5", { "bg-layer-1": isSelected })}
      >
        <button
          type="button"
          className="block w-full text-left"
          aria-expanded={isSelected}
          onClick={() => onSelect(relation)}
        >
          {group === "conflict" ? (
            <span className="block text-13 break-words">{describeRelationConflict(relation, true)}</span>
          ) : group === "blocked" ? (
            <span className="block text-13 break-words">
              {localText("“{name}” is blocked by “{cause}”.", {
                name: relation.target_name,
                cause: relation.source_name,
              })}
            </span>
          ) : (
            <>
              <span className="flex flex-wrap items-center gap-x-1.5 text-13 break-words">
                {relation.source_name}
                <ArrowRight size={14} className="shrink-0 text-tertiary" />
                {relation.target_name}
              </span>
              <span className="block text-11 text-tertiary">
                {[describeRelation(relation), describeBuffer(relation.buffer_days)].filter(Boolean).join(" · ")}
              </span>
            </>
          )}
        </button>
        {isSelected && group !== "blocked" && (
          <div className="mt-1.5">
            <RelationBuffer workspaceSlug={workspace} relation={relation} />
          </div>
        )}
        {isSelected && (
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-12">
            {(["source", "target"] as const).map((end) => (
              <Link
                key={end}
                className="break-words text-accent-primary hover:underline"
                to={`/${workspace}/projects/${relation[`${end}_project_id`]}/issues/${relation[`${end}_id`]}/`}
              >
                {relation[`${end}_name`]}
              </Link>
            ))}
          </p>
        )}
        {group === "conflict" &&
          relation.source_project_id === relation.target_project_id &&
          canEdit(relation.target_project_id) && (
            <div className="mt-2">
              <Button
                variant="secondary"
                size="sm"
                stretch="auto"
                label={localText("Adjust dates")}
                disabled={isBusy}
                onClick={() => void solve(relation)}
              />
            </div>
          )}
        {group === "blocked" && canEdit(relation.target_project_id) && (
          <div className="mt-2">
            <Button
              variant="secondary"
              size="sm"
              stretch="auto"
              label={localText("Only an order")}
              disabled={isBusy}
              onClick={() => void convert(relation.target_project_id, [relation.id])}
            />
          </div>
        )}
      </li>
    );
  };

  const conflicts = inGroup("conflict");
  const blocked = inGroup("blocked");
  const planned = inGroup("planned");
  const done = inGroup("done");
  const heading = "px-5 pt-4 pb-1 text-12 font-medium";
  const blockedProjects = [...new Set(blocked.map((relation) => relation.target_project_id))].filter(canEdit);

  return createPortal(
    <aside
      aria-label={t("planning.dependencies")}
      className="shadow-lg pointer-events-auto fixed top-0 right-0 z-[27] h-dvh w-full max-w-[26rem] overflow-y-auto border-l border-subtle bg-surface-1 pb-6"
    >
      <div className="sticky top-0 z-[1] flex items-center justify-between gap-2 border-b border-subtle bg-surface-1 px-5 py-3">
        <h2 className="text-16 font-medium">{t("planning.dependencies")}</h2>
        <button
          type="button"
          className="size-8 rounded-sm p-2 hover:bg-layer-1"
          aria-label={t("close")}
          title={t("close")}
          ref={closeRef}
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>
      {conflicts.length > 0 ? (
        <section>
          <h3 className={cn(heading, "text-danger-primary")}>
            {localText("Date conflicts")} ({conflicts.length})
          </h3>
          <ul className="divide-y divide-subtle">{conflicts.map((relation) => renderRow(relation, "conflict"))}</ul>
        </section>
      ) : (
        <p className="px-5 pt-4 text-13 text-secondary">{localText("No date conflicts. The order is right.")}</p>
      )}
      {blocked.length > 0 && (
        <section>
          <h3 className={cn(heading, "text-warning-primary")}>
            {localText("Blocked right now")} ({blocked.length})
          </h3>
          <p className="px-5 pb-1 text-12 text-tertiary">
            {localText(
              "“Blocked” is for something that is in the way right now, such as missing material. If it is only about the order, choose “Only an order”."
            )}
          </p>
          <ul className="divide-y divide-subtle">{blocked.map((relation) => renderRow(relation, "blocked"))}</ul>
          {blocked.length > 1 && blockedProjects.length > 0 && (
            <div className="px-5 pt-2">
              <Button
                variant="secondary"
                size="sm"
                stretch="auto"
                label={localText("All of them are only an order")}
                disabled={isBusy}
                onClick={() =>
                  blockedProjects.forEach(
                    (projectId) =>
                      void convert(
                        projectId,
                        blocked.filter((relation) => relation.target_project_id === projectId).map(({ id }) => id)
                      )
                  )
                }
              />
            </div>
          )}
        </section>
      )}
      {planned.length > 0 && (
        <section>
          <h3 className={cn(heading, "text-secondary")}>
            {localText("Planned")} ({planned.length})
          </h3>
          <ul className="divide-y divide-subtle">{planned.map((relation) => renderRow(relation, "planned"))}</ul>
        </section>
      )}
      {done.length > 0 && (
        <section>
          <button
            type="button"
            className={cn(heading, "flex w-full items-center gap-1 text-tertiary")}
            aria-expanded={isDoneOpen}
            onClick={() => setIsDoneOpen(!isDoneOpen)}
          >
            {isDoneOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {localText("Done")} ({done.length})
          </button>
          {isDoneOpen && (
            <ul className="divide-y divide-subtle">{done.map((relation) => renderRow(relation, "done"))}</ul>
          )}
        </section>
      )}
    </aside>,
    document.body
  );
});
