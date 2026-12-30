/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

type Terms = Record<string, Record<string, string>>;

/** Loaded lists of `localText()`, by language. */
export const ownTexts: Record<string, Record<string, string> | undefined> = {};
const ownTerms: Record<string, Terms | undefined> = {};

/** Loads our own German wording. It is ready before the first page is drawn, because every namespace waits for it. */
export async function loadOwnTexts(language: string): Promise<void> {
  if (language !== "de" || ownTexts.de) return;
  const [texts, terms] = await Promise.all([
    import("../schmidbaur/de-texts.json"),
    import("../schmidbaur/de-terms.json"),
  ]);
  ownTerms.de = terms.default;
  ownTexts.de = texts.default;
}

/**
 * Puts our wording over the texts of one namespace, e.g. "Aufgabe" instead of
 * "Arbeitselement". The locale files stay exactly as Plane ships them.
 */
export function withOwnTerms<T>(value: T, language: string, namespace: string): T {
  const terms = ownTerms[language]?.[namespace];
  if (!terms) return value;
  const replace = (item: unknown, path: string): unknown => {
    if (typeof item === "string") return terms[path] ?? item;
    if (item === null || typeof item !== "object" || Array.isArray(item)) return item;
    return Object.fromEntries(
      Object.entries(item).map(([key, child]) => [key, replace(child, path ? `${path}.${key}` : key)])
    );
  };
  return replace(value, "") as T;
}
