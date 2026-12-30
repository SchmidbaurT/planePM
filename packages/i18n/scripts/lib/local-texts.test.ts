/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { applyLocalTexts, findLocalTexts } from "./local-texts";

const TEXTS = { "Save changes": "Änderungen speichern", "Set the date": "Datum setzen", Archiving: "…", to: "zu" };
const run = (body: string, file = "apps/web/components/a.tsx") =>
  applyLocalTexts(file, `import x from "y";\n${body}`, TEXTS);

test("wraps attributes, drawn texts, both arms of a condition and button texts", () => {
  assert.match(run(`const A = () => <B label="Save changes" />;`), /<B label=\{localText\("Save changes"\)\} \/>/);
  assert.match(run(`const A = () => <p>Save changes</p>;`), /<p>\{localText\("Save changes"\)\}<\/p>/);
  assert.match(
    run(`const A = () => <p>{x ? "Save changes" : "Other text"}</p>;`),
    /x \? localText\("Save changes"\) : "Other/
  );
  assert.match(
    run(`const A = () => <B text={{ loading: "Archiving", default: "x" }} />;`),
    /loading: localText\("Archiving"\)/
  );
});

test("keeps the space between a text and the element next to it", () => {
  assert.match(run(`const A = () => <p>Set the date <b>x</b></p>;`), /localText\("Set the date "\)/);
  assert.match(
    run(`const A = () => (\n  <p>\n    Save changes\n  </p>\n);`),
    /<p>\n {4}\{localText\("Save changes"\)\}\n {2}<\/p>/
  );
});

test("adds the import once and changes nothing on a second run", () => {
  const once = run(`const A = () => <B label="Save changes" title="Set the date" />;`);
  assert.equal(once.match(/import \{ localText \} from "@plane\/i18n";/g)?.length, 1);
  assert.equal(applyLocalTexts("apps/web/components/a.tsx", once, TEXTS), once);
});

test("leaves unknown texts, logic and texts that are read while the file loads", () => {
  assert.doesNotMatch(run(`const A = () => <B label="Something else" />;`), /localText/);
  assert.doesNotMatch(run(`const f = () => x === "Save changes";`), /localText/);
  assert.doesNotMatch(run(`const LIST = [{ label: "Save changes" }];`), /localText/);
  assert.equal(findLocalTexts("a.tsx", `const LIST = [{ label: "Save changes" }];`)[0]?.insideFunction, false);
});

test("translates single words in the activity log alone", () => {
  assert.match(
    run(`const A = () => <p>to <b>x</b></p>;`, "apps/web/components/core/activity.tsx"),
    /localText\("to "\)/
  );
  assert.doesNotMatch(run(`const A = () => <p>to <b>x</b></p>;`), /localText/);
});
