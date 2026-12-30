/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

const PRODUCT_NAME = "SchmidbaurPM";

/**
 * Puts our product name into the translated texts while they load.
 *
 * The locale files stay exactly as Plane ships them, so an update of Plane
 * never conflicts there. German also has the genitive "Planes"; in other
 * languages that word is a normal noun (Spanish for "plans").
 */
export function withProductName<T>(value: T, language: string): T {
  if (typeof value === "string") {
    const text = language === "de" ? value.replace(/\bPlanes\b/g, `${PRODUCT_NAME}s`) : value;
    return text.replace(/\bPlane\b/g, PRODUCT_NAME) as T;
  }
  if (Array.isArray(value)) return value.map((item) => withProductName(item, language)) as T;
  if (value !== null && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withProductName(item, language)])) as T;
  return value;
}
