/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { WorkspaceMilestonesRoot } from "@/components/milestones/workspace-root";
import type { Route } from "./+types/page";

export default function MilestonesPage({ params }: Route.ComponentProps) {
  return <WorkspaceMilestonesRoot workspaceSlug={params.workspaceSlug} />;
}
