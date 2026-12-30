/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { i18nInstance } from "./instance";
import { ownTexts } from "./own-texts";

/**
 * Translates a text that Plane has written straight into the source code.
 *
 * The English text is the key, so nothing changes for languages without an own
 * list and no key has to be added to every locale file. The German list is
 * `schmidbaur/de-texts.json`. Call it while rendering, not while a file loads:
 * the language is not known then.
 */
export function localText(text: string, params?: Record<string, string | number>): string {
  if (!text) return text; // Plane also draws labels it has no value for
  const key = text.trim();
  const translated = ownTexts[i18nInstance.language]?.[key];
  const result = translated === undefined ? text : text.replace(key, () => translated);
  if (!params) return result;
  return result.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(params[name] ?? placeholder));
}
