/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { i18nInstance } from "./instance";

/** Tells `listener` the language: now, if it is known already, and whenever it changes. */
export function onLanguageChange(listener: (language: string) => void): void {
  if (i18nInstance.resolvedLanguage) listener(i18nInstance.resolvedLanguage);
  i18nInstance.on("languageChanged", listener);
}
