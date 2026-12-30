/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Locale } from "date-fns";
import { format } from "date-fns";
import { de } from "date-fns/locale/de";

/** Plane writes its date formats the American way. This is how the same dates are written in German. */
const GERMAN_FORMATS: Record<string, string> = {
  "MMM dd, yyyy": "dd.MM.yyyy",
  "MMM dd": "dd.MM.",
  "MMM, yyyy": "MMM yyyy",
  "MMM d, yyyy h:mma": "dd.MM.yyyy, HH:mm",
};

let isGerman = false;

/** The web app calls this whenever the language is set. Without it, dates stay as Plane writes them. */
export const setDateLanguage = (language: string): void => {
  isGerman = language === "de";
};

/** The date-fns locale of the chosen language; undefined stands for English. */
export const getDateLocale = (): Locale | undefined => (isGerman ? de : undefined);

/** Like `format` of date-fns, in the chosen language. Not for dates that are sent to the server. */
export const formatDateInLanguage = (date: Date | string | number, formatToken: string): string =>
  isGerman ? format(date, GERMAN_FORMATS[formatToken] ?? formatToken, { locale: de }) : format(date, formatToken);
