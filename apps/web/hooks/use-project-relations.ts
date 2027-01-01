/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useParams } from "next/navigation";
import { sortBy } from "lodash-es";
import useSWR from "swr";
import type { TTimelineRelation } from "@plane/types";
import { getRelationGroup } from "@/helpers/timeline-dependencies";
import { useUser } from "@/hooks/store/user";
import { planningService } from "@/services/planning.service";

/** All relations of the given projects. Every place that shows them shares one request. */
export const useProjectRelations = (workspaceSlug: string | undefined, projectIds: string[]) => {
  const { data: user } = useUser();
  const ids = sortBy([...new Set(projectIds)]);
  return useSWR(
    user && workspaceSlug && ids.length > 0 ? ["timeline-relations", workspaceSlug, user.id, ids.join(",")] : null,
    () => planningService.relations(workspaceSlug!, [], ids)
  );
};

const NONE: TTimelineRelation[] = [];

/** The relations of the project whose dates do not fit together. */
export const useDateConflicts = (projectId: string | null | undefined): TTimelineRelation[] => {
  const { workspaceSlug } = useParams();
  const { data } = useProjectRelations(workspaceSlug?.toString(), projectId ? [projectId] : []);
  return data?.filter((relation) => getRelationGroup(relation) === "conflict") ?? NONE;
};

/** The order of two work items, if there is one */
export const usePlannedRelation = (
  workspaceSlug: string,
  projectId: string | null | undefined,
  issueId: string,
  otherId: string
) => {
  const { data } = useProjectRelations(workspaceSlug, projectId ? [projectId] : []);
  return data?.find(
    ({ source_id, target_id, relation_type }) =>
      ["finish_to_start", "start_before", "finish_before"].includes(relation_type) &&
      ((source_id === issueId && target_id === otherId) || (source_id === otherId && target_id === issueId))
  );
};
