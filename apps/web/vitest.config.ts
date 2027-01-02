/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      "next/navigation": fileURLToPath(new URL("./app/compat/next/navigation.ts", import.meta.url)),
    },
  },
  test: {
    include: [
      "helpers/bulk-change.test.ts",
      "helpers/customer-plan.test.ts",
      "helpers/deadline.test.ts",
      "helpers/german-texts.test.ts",
      "helpers/issue-progress.test.ts",
      "helpers/logo-image.test.ts",
      "helpers/external-work.test.ts",
      "helpers/meeting.test.ts",
      "helpers/milestone-axis.test.ts",
      "helpers/portfolio.test.ts",
      "helpers/phase-plan.test.ts",
      "helpers/phase-view.test.ts",
      "helpers/work-calendar.test.ts",
      "helpers/phase.test.ts",
      "helpers/planning.test.ts",
      "helpers/timeline-dependencies.test.ts",
      "helpers/timeline-position.test.ts",
      "components/issues/issue-layouts/issue-layout-HOC.test.tsx",
      "components/resources/**/*.test.tsx",
      "components/portfolio/**/*.test.tsx",
      "components/gantt-chart/**/*.test.tsx",
      "components/project/templates.test.tsx",
      "components/project/milestones.test.tsx",
      "components/profile/overview/work-plan.test.tsx",
      "components/dropdowns/state/*.test.tsx",
    ],
    environment: "jsdom",
    setupFiles: ["../../packages/blocks/vitest.setup.dom.ts"],
  },
});
