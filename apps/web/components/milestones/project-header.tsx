/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Diamond } from "lucide-react";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Header } from "@plane/blocks/layout";
import { useTranslation } from "@plane/i18n";
import { CommonProjectBreadcrumbs } from "@/components/breadcrumbs/common";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { DeadlineCountdown } from "@/components/project/deadline-countdown";
import { MilestoneManager } from "@/components/project/milestones";
import { useProject } from "@/hooks/store/use-project";

type Props = {
  workspaceSlug: string;
  projectId: string;
  milestoneId?: string;
  onMilestone: (id?: string) => void;
};

export const ProjectMilestonesHeader = observer(function ProjectMilestonesHeader(props: Props) {
  const { workspaceSlug, projectId, milestoneId, onMilestone } = props;
  const { t } = useTranslation();
  const { loader } = useProject();
  return (
    <Header>
      <Header.LeftItem>
        <div className="flex items-center gap-2.5">
          <Breadcrumbs isLoading={loader === "init-loader"} className="flex-grow-0">
            <CommonProjectBreadcrumbs workspaceSlug={workspaceSlug} projectId={projectId} />
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink
                  label={t("planning.milestones")}
                  href={`/${workspaceSlug}/projects/${projectId}/milestones/`}
                  icon={<Diamond className="size-4 text-tertiary" />}
                  isLast
                />
              }
              isLast
            />
          </Breadcrumbs>
          <DeadlineCountdown workspace={workspaceSlug} project={projectId} onOpen={onMilestone} />
        </div>
      </Header.LeftItem>
      <Header.RightItem>
        <MilestoneManager
          workspace={workspaceSlug}
          project={projectId}
          selectedId={milestoneId}
          onCloseSelection={() => onMilestone(undefined)}
          label={t("edit")}
        />
      </Header.RightItem>
    </Header>
  );
});
