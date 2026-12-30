/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/*/index.ts", "src/charts/*/index.ts", "src/emoji-icon-picker/data.ts"],
  format: ["esm"],
  dts: true,
  loader: { ".png": "dataurl" },
  copy: ["src/brand/brand.css"],
  platform: "neutral",
});
