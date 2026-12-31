/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { PhaseViewRoot } from "@/components/phase-view/root";
import type { Route } from "./+types/page";

export default function PhasePage({ params }: Route.ComponentProps) {
  return <PhaseViewRoot key={params.phaseId} workspaceSlug={params.workspaceSlug} phaseId={params.phaseId} />;
}
