/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { NumberField } from "@makeplane/propel/components/number-field";
import { Slider } from "@makeplane/propel/components/slider";
import { AddOutline, MinusOutline } from "@makeplane/propel/icons";
import { localText, useTranslation } from "@plane/i18n";
import type { TIssue } from "@plane/types";
import { clampProgress, getProgressUpdate, PROGRESS_STEP } from "@/helpers/issue-progress";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { ProgressBar } from "./progress-bar";
import { useProgress } from "./use-progress";

const SAVE_DELAY = 500;

type Props = {
  issue: TIssue;
  onChange: (data: Partial<TIssue>) => void;
  disabled?: boolean;
};

/** Names what holds up a blocked work item that has reached 100 %. */
const BlockedNote = observer(function BlockedNote({ issue }: { issue: TIssue }) {
  const { workspaceSlug } = useParams();
  const {
    issue: { getIssueById },
    relation: { fetchRelations, getRelationByIssueIdRelationType },
  } = useIssueDetail();
  useSWR(
    workspaceSlug && issue.project_id ? `PROGRESS_BLOCKED_BY_${issue.id}` : null,
    () => fetchRelations(workspaceSlug.toString(), issue.project_id ?? "", issue.id),
    { revalidateOnFocus: false }
  );
  const names = (getRelationByIssueIdRelationType(issue.id, "blocked_by") ?? [])
    .map((id) => getIssueById(id)?.name)
    .filter(Boolean)
    .join(", ");

  return (
    <p className="text-caption-md-regular text-danger-primary">
      {names
        ? localText("Cannot be marked as done yet. Blocked by: {names}", { names })
        : localText("Cannot be marked as done yet, the task is blocked.")}
    </p>
  );
});

/** Slider and number for the progress of a work item, with the question whether it is done at 100 %. */
export const ProgressEditor = observer(function ProgressEditor({ issue, onChange, disabled = false }: Props) {
  const { t, currentLocale } = useTranslation();
  const { value, text, state, states, isDone, isCalculated, isCancelled } = useProgress(issue);
  // The value while it is being moved, it is saved on letting go
  const [draft, setDraft] = useState<number | null>(null);

  const label = t("planning.progress");
  const doneState = states?.find((option) => option.group === "completed");

  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; run: () => void } | null>(null);

  // Several steps in a row (arrow keys, plus and minus) are saved, and recorded in the history, as one change
  const save = (next: number | null) => {
    if (waiting.current) clearTimeout(waiting.current.timer);
    const run = () => {
      waiting.current = null;
      setDraft(null);
      const progress = next === null ? value : clampProgress(next);
      if (progress !== value) onChange(getProgressUpdate(progress, state, states));
    };
    waiting.current = { run, timer: setTimeout(run, SAVE_DELAY) };
  };

  // Closing the menu right after a step must not lose it
  useEffect(
    () => () => {
      if (!waiting.current) return;
      clearTimeout(waiting.current.timer);
      waiting.current.run();
    },
    []
  );

  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      {isDone || isCalculated || disabled ? (
        <div className="flex min-h-7 items-center gap-2">
          <ProgressBar value={value} className="min-w-10 flex-1" />
          <span className="shrink-0 text-body-xs-medium text-primary tabular-nums">{text}</span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3">
          {/* The slider brings a line with its number, which stands in the field next to it already */}
          <div className="min-w-28 flex-1 [&>*>*:first-child]:hidden">
            <Slider
              size="sm"
              aria-label={label}
              min={0}
              max={100}
              step={PROGRESS_STEP}
              value={draft ?? value}
              onValueChange={(next) => setDraft(next)}
              onValueCommitted={(next) => save(next)}
            />
          </div>
          {/* A typed number counts on leaving the field, Enter does the same */}
          <div
            role="presentation"
            className="shrink-0"
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.target.blur();
            }}
          >
            <NumberField
              size="sm"
              aria-label={label}
              min={0}
              max={100}
              step={PROGRESS_STEP}
              locale={currentLocale}
              format={{ style: "unit", unit: "percent" }}
              value={draft ?? value}
              onValueChange={(next) => setDraft(next)}
              onValueCommitted={(next) => save(next)}
              decrement={
                <IconButton
                  variant="ghost"
                  size="xs"
                  aria-label={localText("Less")}
                  icon={<Icon icon={MinusOutline} />}
                />
              }
              increment={
                <IconButton
                  variant="ghost"
                  size="xs"
                  aria-label={localText("More")}
                  icon={<Icon icon={AddOutline} />}
                />
              }
            />
          </div>
        </div>
      )}
      {isDone && (
        <p className="text-caption-md-regular text-tertiary">{localText("Finished tasks are always at 100 %.")}</p>
      )}
      {isCalculated && (
        <p className="text-caption-md-regular text-tertiary">
          {localText("Calculated from the sub-work items, longer ones count for more.")}
        </p>
      )}
      {value === 100 &&
        draft === null &&
        !isDone &&
        !isCancelled &&
        (state?.is_blocked ? (
          <BlockedNote issue={issue} />
        ) : (
          !disabled &&
          doneState && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-caption-md-medium text-primary">{localText("Mark the task as done?")}</span>
              <Button
                variant="secondary"
                size="xs"
                stretch="auto"
                label={localText("Mark as done")}
                onClick={() => onChange({ state_id: doneState.id })}
              />
            </div>
          )
        ))}
    </div>
  );
});
