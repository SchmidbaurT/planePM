/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { MeetingRoot } from "@/components/meeting/root";
import type { Route } from "./+types/page";

export default function MeetingPage({ params }: Route.ComponentProps) {
  return <MeetingRoot workspaceSlug={params.workspaceSlug} />;
}
