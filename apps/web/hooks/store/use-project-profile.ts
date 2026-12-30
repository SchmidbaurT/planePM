/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useContext } from "react";
import { StoreContext } from "@/lib/store-context";
import type { ProjectProfileStore } from "@/store/project-profile.store";

export const useProjectProfile = (): ProjectProfileStore => {
  const context = useContext(StoreContext);
  if (context === undefined) throw new Error("useProjectProfile must be used within StoreProvider");
  return context.projectProfile;
};
