/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { CustomersRoot } from "@/components/customers/root";
import type { Route } from "./+types/page";

export default function CustomersPage({ params }: Route.ComponentProps) {
  return <CustomersRoot workspaceSlug={params.workspaceSlug} />;
}
