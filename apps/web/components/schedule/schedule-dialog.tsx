/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { TriangleAlert } from "lucide-react";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { localText, useTranslation } from "@plane/i18n";
import type { TScheduleChange, TScheduleResult } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { describeUsedBuffer } from "@/helpers/deadline";
import { describeConflict } from "@/helpers/timeline-dependencies";
import { getEntriesWithin } from "@/helpers/work-calendar";
import { useSchedule } from "@/hooks/store/use-schedule";
import { useUser } from "@/hooks/store/user";
import { useWorkCalendar } from "@/hooks/use-work-calendar";
import { planningService } from "@/services/planning.service";

const formatSpan = (start: string | null, end: string | null) =>
  [start, end]
    .filter((date, index, dates) => date && dates.indexOf(date) === index)
    .map((date) => renderFormattedDate(date))
    .join(" – ");

const describeReason = ({ reason, because }: TScheduleChange) => {
  const name = because ?? "";
  if (reason === "parent") return localText("belongs to “{name}”", { name });
  if (reason === "children") return localText("contains “{name}”", { name });
  return localText("depends on “{name}”", { name });
};

const useResourceName = (workspaceSlug: string, id: string | undefined) => {
  const { data: user } = useUser();
  const { data } = useSWR(id && user ? ["planning-resources", workspaceSlug, user.id] : null, () =>
    planningService.resources(workspaceSlug)
  );
  return data?.find((resource) => resource.id === id)?.name;
};

const describeBooking = (resource: string, day: string | undefined, isOnlyAlone: boolean, count: number) => {
  const date = renderFormattedDate(day) ?? "";
  if (isOnlyAlone && count > 1)
    return localText("Moving only the selected ones is not possible, {resource} would be booked twice on {date}.", {
      resource,
      date,
    });
  if (isOnlyAlone)
    return localText("“Only this task” is not possible, {resource} would be booked twice on {date}.", {
      resource,
      date,
    });
  return localText("{resource} would be booked twice on {date}. The tasks cannot all be moved.", { resource, date });
};

function Warnings({
  workspaceSlug,
  preview,
  isOwnChange,
  count,
}: {
  workspaceSlug: string;
  preview: TScheduleResult;
  isOwnChange: boolean;
  count: number;
}) {
  const { deliveries, buffers, conflicts } = preview;
  const conflict = preview.resource_conflict ?? (isOwnChange ? preview.resource_conflict_alone : undefined);
  const isOnlyAlone = !preview.resource_conflict;
  const resource = useResourceName(workspaceSlug, conflict?.resource_id) ?? localText("A resource");
  const lines = [
    ...deliveries.map(({ name, days }) =>
      days === 1
        ? localText("The end is one day after “{name}”.", { name })
        : localText("The end is {count} days after “{name}”.", { count: days, name })
    ),
    // Whoever is late anyway does not need to hear about the buffer as well
    ...buffers.filter(({ name }) => !deliveries.some((delivery) => delivery.name === name)).map(describeUsedBuffer),
    ...conflicts
      .slice(0, 3)
      .map((item) => describeConflict(item, item.target_name ?? localText("a work item in another project"))),
  ];
  return (
    <>
      {conflict && (
        <p role="alert" className="flex gap-2 rounded-md bg-danger-subtle p-3 text-13 text-danger-primary">
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          {describeBooking(resource, conflict.date, isOnlyAlone, count)}
        </p>
      )}
      {lines.length > 0 && (
        <ul className="space-y-1 rounded-md bg-warning-subtle p-3 text-13 text-warning-primary">
          {lines.map((line) => (
            <li key={line} className="flex gap-2">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" />
              {line}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Shows what else moves when dates change, before anything is saved. */
export const ScheduleDialog = observer(function ScheduleDialog() {
  const { t } = useTranslation();
  const { question } = useSchedule();
  const { days } = useWorkCalendar();
  const captionId = useId();
  if (!question) return null;
  const { preview, workspaceSlug, isOwnChange, isUpdated, isBusy, decide } = question;
  const count = preview.changes.length;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) decide("cancel");
      }}
    >
      <DialogContent size="lg">
        <DialogMain>
          <DialogHeader>
            <DialogTitle>
              {isOwnChange ? localText("Move dependent tasks as well?") : localText("Move the tasks after it?")}
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-4">
              {isUpdated && (
                <p role="status" className="text-13 text-secondary">
                  {localText("The plan has changed in the meantime. These are the new dates.")}
                </p>
              )}
              <p id={captionId} className="text-13 text-secondary">
                {count === 1
                  ? localText("For the order to be right, one task has to move:")
                  : localText("For the order to be right, {count} tasks have to move:", { count })}
              </p>
              <div className="max-h-[45vh] overflow-auto rounded-md border border-subtle">
                <table className="w-full text-left text-13" aria-describedby={captionId}>
                  <thead className="sticky top-0 bg-layer-1 text-12 text-secondary">
                    <tr>
                      <th className="px-3 py-2 font-medium">{localText("Task")}</th>
                      <th className="px-3 py-2 font-medium">{localText("So far")}</th>
                      <th className="px-3 py-2 font-medium">{localText("New")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-subtle">
                    {preview.changes.map((change) => (
                      <tr key={change.id} className="align-top">
                        <td className="px-3 py-2">
                          <span className="block break-words">{change.name}</span>
                          <span className="block text-11 break-words text-tertiary">{describeReason(change)}</span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-secondary">
                          {formatSpan(change.old_start_date, change.old_target_date)}
                        </td>
                        <td className="px-3 py-2 font-medium whitespace-nowrap">
                          {formatSpan(change.start_date, change.target_date)}
                          {getEntriesWithin(change.start_date, change.target_date, days.entries).map((entry) => (
                            <span key={entry.id} className="block text-11 font-regular text-tertiary">
                              {entry.name}
                            </span>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Warnings
                workspaceSlug={workspaceSlug}
                preview={preview}
                isOwnChange={isOwnChange}
                count={question.count}
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  size="md"
                  stretch="auto"
                  label={t("cancel")}
                  disabled={isBusy}
                  onClick={() => decide("cancel")}
                />
                {isOwnChange && (
                  <Button
                    variant="secondary"
                    size="md"
                    stretch="auto"
                    label={
                      question.count > 1
                        ? localText("Only the {count} selected", { count: question.count })
                        : localText("Only this task")
                    }
                    disabled={isBusy || !!preview.resource_conflict_alone}
                    onClick={() => decide("none")}
                  />
                )}
                <Button
                  variant="primary"
                  size="md"
                  stretch="auto"
                  label={isOwnChange ? localText("Move all") : localText("Move")}
                  disabled={isBusy || !!preview.resource_conflict}
                  onClick={() => decide("all")}
                />
              </div>
            </div>
          </DialogBody>
        </DialogMain>
      </DialogContent>
    </Dialog>
  );
});
