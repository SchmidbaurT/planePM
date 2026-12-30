/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * Puts the hard-coded texts of the web app that our German list knows into `localText()`.
 *
 * Run it after an update of Plane: `pnpm --filter @plane/i18n run local-texts`. A conflict in such a
 * line is solved by taking Plane's line; this script then adds `localText()` again.
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { applyLocalTexts, findLocalTexts } from "./lib/local-texts";

const ROOT = resolve(import.meta.dirname, "../../..");
/** Areas nobody uses with us, and code that runs before or outside of the pages. */
const SKIPPED =
  /\.test\.|components\/(onboarding|integration|license|web-hooks|api-token|exporter|account|instance|auth-screens|icons|global)\/|workspace\/billing|project\/(publish-project|integration-card)|modals\/gpt|components\/common\/activity\/|\/layout\.tsx$|workspace-invitations|create-workspace|\/webhooks\//;

const texts = JSON.parse(readFileSync(resolve(ROOT, "packages/i18n/src/schmidbaur/de-texts.json"), "utf8"));
const files = execFileSync("git", ["ls-files", "apps/web/app/(all)", "apps/web/components", "apps/web/hooks"], {
  cwd: ROOT,
  encoding: "utf8",
  maxBuffer: 1e8,
})
  .split("\n")
  .filter((file) => /\.tsx?$/.test(file) && !SKIPPED.test(file));

let changed = 0;
for (const file of files) {
  const path = resolve(ROOT, file);
  const source = readFileSync(path, "utf8");
  for (const item of findLocalTexts(file, source, texts))
    if (!item.insideFunction && item.text in texts)
      console.log(`${file}:${item.line} is read while the file loads, use localText() where it is drawn: ${item.text}`);
  const result = applyLocalTexts(file, source, texts);
  if (result === source) continue;
  writeFileSync(path, result);
  changed += 1;
}
console.log(`${changed} files changed`);
