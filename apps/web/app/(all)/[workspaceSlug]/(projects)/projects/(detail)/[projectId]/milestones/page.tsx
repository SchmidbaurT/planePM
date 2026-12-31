/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useSearchParams } from "react-router";
import { useTranslation } from "@plane/i18n";
import { PageHead } from "@/components/core/page-title";
import { ProjectMilestonesRoot } from "@/components/milestones/project-root";
import { useProject } from "@/hooks/store/use-project";
import type { Route } from "./+types/page";

function ProjectMilestonesPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  const { t } = useTranslation();
  const { getProjectById } = useProject();
  // In the address, so that other pages can link to a single milestone
  const [search, setSearch] = useSearchParams();
  const name = getProjectById(projectId)?.name;
  return (
    <>
      <PageHead title={name ? `${name} - ${t("planning.milestones")}` : undefined} />
      <ProjectMilestonesRoot
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        selectedId={search.get("milestone") ?? undefined}
        onSelect={(id) => setSearch(id ? { milestone: id } : {}, { replace: true })}
      />
    </>
  );
}

export default observer(ProjectMilestonesPage);
