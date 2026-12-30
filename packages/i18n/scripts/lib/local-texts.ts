/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import ts from "typescript";
import { scanSource } from "./hardcoded";

const ENTITIES: Record<string, string> = {
  "&apos;": "'",
  "&quot;": '"',
  "&nbsp;": "\u00a0",
  "&amp;": "&",
  "&gt;": ">",
  "&lt;": "<",
};
const decode = (text: string) => text.replace(/&(apos|quot|nbsp|amp|gt|lt);/g, (entity) => ENTITIES[entity] ?? entity);

/** The text React renders for a JSX text node: line breaks and their indentation go, spaces within a line stay. */
const renderedJsxText = (raw: string) =>
  decode(
    raw
      .split("\n")
      .map((line, index, lines) => {
        const start = index === 0 ? line : line.trimStart();
        return index === lines.length - 1 ? start : start.trimEnd();
      })
      .filter(Boolean)
      .join(" ")
  );

export interface LocalText {
  start: number;
  end: number;
  line: number;
  text: string;
  replacement: string;
  /** False when the text is evaluated while the file loads, before the language is known. */
  insideFunction: boolean;
}

const isInsideFunction = (node: ts.Node): boolean => {
  for (let parent = node.parent; parent; parent = parent.parent) if (ts.isFunctionLike(parent)) return true;
  return false;
};

/** Single words such as "to" or "created" are looked up in the activity log alone; elsewhere they are too ambiguous. */
const isActivityLog = (file: string) => /activity/.test(file);

/** A string that a JSX expression draws directly, e.g. both arms of `{isBusy ? "Saving" : "Save"}`. */
const isDrawnString = (node: ts.Node): boolean => {
  let current = node;
  while (ts.isConditionalExpression(current.parent) && current !== current.parent.condition) current = current.parent;
  return ts.isJsxExpression(current.parent) && !ts.isJsxAttribute(current.parent.parent);
};

/** The two texts of a button, `{{ loading: "Archiving", default: "Archive" }}`. */
const isButtonText = (node: ts.Node, sf: ts.SourceFile): boolean =>
  ts.isPropertyAssignment(node.parent) &&
  node.parent.initializer === node &&
  ["loading", "default"].includes(node.parent.name.getText(sf)) &&
  ts.isObjectLiteralExpression(node.parent.parent) &&
  ts.isJsxExpression(node.parent.parent.parent);

/** Hard-coded texts of a source file that can be put into `localText()` without changing the English page. */
export function findLocalTexts(file: string, source: string, texts: Record<string, string> = {}): LocalText[] {
  const wanted = new Set(scanSource(file, source).map((hit) => `${hit.line}|${hit.text}`));
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: LocalText[] = [];
  const visit = (node: ts.Node) => {
    const isLiteral = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
    if (isLiteral || ts.isJsxText(node)) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      const text = ts.isJsxText(node) ? renderedJsxText(node.text) : node.text;
      const isWord = isActivityLog(file) && text.trim() in texts && (ts.isJsxText(node) || isDrawnString(node));
      const isKnownButton = text.trim() in texts && isButtonText(node, sf);
      if (isWord || isKnownButton || wanted.has(`${line}|${node.text.trim().replace(/\s+/g, " ")}`)) {
        const call = `localText(${JSON.stringify(text)})`;
        const inBraces = ts.isJsxText(node) || ts.isJsxAttribute(node.parent);
        const full = node.getFullText(sf);
        // Keep the line breaks around a JSX text, so the diff shows the changed line alone.
        const before = ts.isJsxText(node) ? (/^\s*\n\s*/.exec(full)?.[0].length ?? 0) : 0;
        const after = ts.isJsxText(node) ? (/\n\s*$/.exec(full)?.[0].length ?? 0) : 0;
        found.push({
          start: (ts.isJsxText(node) ? node.getFullStart() : node.getStart(sf)) + before,
          end: node.getEnd() - after,
          line,
          text: text.trim(),
          replacement: inBraces ? `{${call}}` : call,
          insideFunction: isInsideFunction(node),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

const IMPORT = /^import \{([^}]*)\} from "@plane\/i18n";$/m;

/** Adds `localText` to the import from `@plane/i18n`, or adds that import after the first one. */
function withImport(source: string): string {
  if (/import \{[^}]*\blocalText\b[^}]*\} from "@plane\/i18n"/.test(source)) return source;
  if (IMPORT.test(source))
    return source.replace(IMPORT, (_, names: string) => {
      const all = [...names.split(","), "localText"].map((name) => name.trim()).filter(Boolean);
      return `import { ${all.toSorted().join(", ")} } from "@plane/i18n";`;
    });
  const position = source.search(/^import /m);
  return `${source.slice(0, position)}import { localText } from "@plane/i18n";\n${source.slice(position)}`;
}

/** Puts every hard-coded text that has an entry in `texts` into `localText()`. */
export function applyLocalTexts(file: string, source: string, texts: Record<string, string>): string {
  const changes = findLocalTexts(file, source, texts).filter((item) => item.insideFunction && item.text in texts);
  if (changes.length === 0) return source;
  let result = source;
  for (const change of changes.toSorted((a, b) => b.start - a.start))
    result = result.slice(0, change.start) + change.replacement + result.slice(change.end);
  return withImport(result);
}
