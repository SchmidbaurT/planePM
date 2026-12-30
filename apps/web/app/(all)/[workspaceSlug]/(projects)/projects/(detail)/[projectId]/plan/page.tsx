/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useTranslation } from "@plane/i18n";
import { PageHead } from "@/components/core/page-title";
import { PhasePlanRoot } from "@/components/phase-plan/root";
import { useProject } from "@/hooks/store/use-project";
import type { Route } from "./+types/page";

function ProjectPlanPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  const { t } = useTranslation();
  const { getProjectById } = useProject();
  const name = getProjectById(projectId)?.name;
  return (
    <>
      <PageHead title={name ? `${name} - ${t("planning.project_plan")}` : undefined} />
      <PhasePlanRoot key={projectId} workspaceSlug={workspaceSlug} projectId={projectId} />
    </>
  );
}

export default observer(ProjectPlanPage);
