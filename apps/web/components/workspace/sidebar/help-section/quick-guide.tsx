/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { CloseOutline } from "@makeplane/propel/icons";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogCloseGroup,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { localText, useTranslation } from "@plane/i18n";

/** The everyday steps of a new colleague. Keep it at five, so it stays readable in a minute. */
const getSteps = () => [
  {
    title: localText("Find your work"),
    text: localText("Open “Your work” on the left. The top shows what is due today or overdue."),
  },
  {
    title: localText("Add a task"),
    text: localText("Click “Add work item” in the project, enter title, period and assignees, then save."),
  },
  {
    title: localText("Move a date"),
    text: localText("Drag the bar in the timeline. Dragging its left or right edge changes the duration."),
  },
  {
    title: localText("Report progress"),
    text: localText(
      "Open the task and move the progress slider, or choose its state at the top. “Done” is always 100 %. Use “Blocked” only when work has stopped, and select the task that holds it up."
    ),
  },
  {
    title: localText("See all projects"),
    text: localText("Open “Project overview” on the left. It shows every project and its milestones on one timeline."),
  },
];

export function QuickGuide({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="sm">
        <DialogCloseGroup>
          <IconButton
            variant="ghost"
            size="xs"
            aria-label={t("close")}
            icon={<Icon icon={CloseOutline} />}
            render={<DialogClose />}
          />
        </DialogCloseGroup>
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>{localText("Quick guide")}</DialogTitle>
            </DialogHeading>
          </DialogHeader>
          <DialogBody tabIndex={0}>
            <ol className="flex flex-col gap-4">
              {getSteps().map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span className="w-4 shrink-0 text-body-sm-medium text-tertiary">{index + 1}</span>
                  <div>
                    <h3 className="text-body-sm-medium text-primary">{step.title}</h3>
                    <p className="text-body-sm-regular text-secondary">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </DialogBody>
        </DialogMain>
      </DialogContent>
    </Dialog>
  );
}
