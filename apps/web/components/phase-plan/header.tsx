/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Button } from "@makeplane/propel/components/button";
import { TimelineOutline } from "@makeplane/propel/icons";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Header } from "@plane/blocks/layout";
import { localText, useTranslation } from "@plane/i18n";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { CommonProjectBreadcrumbs } from "@/components/breadcrumbs/common";
import { CustomerPlanDialog } from "@/components/customer-plan/dialog";
import { DeadlineCountdown } from "@/components/project/deadline-countdown";
import { MilestoneManager } from "@/components/project/milestones";
import { useProject } from "@/hooks/store/use-project";

type Props = {
  workspaceSlug: string;
  projectId: string;
  milestoneId?: string;
  onMilestone: (id?: string) => void;
  isEditable: boolean;
  isAllOpen: boolean;
  onToggleAll: () => void;
  onAgree: () => void;
  onAdd: () => void;
};

export const PhasePlanHeader = observer(function PhasePlanHeader(props: Props) {
  const { workspaceSlug, projectId, milestoneId, onMilestone, isEditable } = props;
  const { isAllOpen, onToggleAll, onAgree, onAdd } = props;
  const { t } = useTranslation();
  const { loader } = useProject();
  const [isPlanOpen, setIsPlanOpen] = useState(false);
  return (
    <Header>
      <Header.LeftItem>
        <div className="flex items-center gap-2.5">
          <Breadcrumbs isLoading={loader === "init-loader"} className="flex-grow-0">
            <CommonProjectBreadcrumbs workspaceSlug={workspaceSlug} projectId={projectId} />
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink
                  label={t("planning.project_plan")}
                  href={`/${workspaceSlug}/projects/${projectId}/plan/`}
                  icon={<TimelineOutline className="size-4 text-tertiary" />}
                  isLast
                />
              }
              isLast
            />
          </Breadcrumbs>
          <DeadlineCountdown
            workspace={workspaceSlug}
            project={projectId}
            onOpen={isEditable ? onMilestone : undefined}
          />
        </div>
      </Header.LeftItem>
      <Header.RightItem>
        <Button
          variant="secondary"
          size="md"
          stretch="auto"
          label={isAllOpen ? localText("Close all") : localText("Open all")}
          onClick={onToggleAll}
        />
        {isEditable && (
          <>
            <Button
              variant="secondary"
              size="md"
              stretch="auto"
              label={localText("Record as agreed")}
              onClick={onAgree}
            />
            <Button
              variant="secondary"
              size="md"
              stretch="auto"
              label={localText("PDF for the customer")}
              onClick={() => setIsPlanOpen(true)}
            />
            <MilestoneManager
              workspace={workspaceSlug}
              project={projectId}
              selectedId={milestoneId}
              onCloseSelection={() => onMilestone(undefined)}
            />
            <Button variant="primary" size="md" stretch="auto" label={t("issue.add.label")} onClick={onAdd} />
            {isPlanOpen && (
              <CustomerPlanDialog
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                onClose={() => setIsPlanOpen(false)}
              />
            )}
          </>
        )}
      </Header.RightItem>
    </Header>
  );
});
