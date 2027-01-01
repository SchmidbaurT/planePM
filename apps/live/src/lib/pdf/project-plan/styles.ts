/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { createRequire } from "node:module";
import path from "node:path";
import { Font, StyleSheet } from "@react-pdf/renderer";

const require = createRequire(import.meta.url);

/** Each alphabet is a file of its own, and so a family of its own here */
const SUBSETS = { "": "latin", " Extended": "latin-ext", " Greek": "greek", " Cyrillic": "cyrillic" };

const register = (family: string, name: string, weights: number[], alphabets: (keyof typeof SUBSETS)[]) => {
  const folder = path.dirname(require.resolve(`@fontsource/${name}/package.json`));
  for (const suffix of alphabets)
    Font.register({
      family: `${family}${suffix}`,
      fonts: weights.map((fontWeight) => ({
        src: path.join(folder, `files/${name}-${SUBSETS[suffix]}-${fontWeight}-normal.woff`),
        fontWeight,
      })),
    });
};
register("Archivo", "archivo", [600, 700], ["", " Extended"]);
register("Plex Sans", "ibm-plex-sans", [400, 600], ["", " Extended", " Greek", " Cyrillic"]);

const OTHER_ALPHABETS = ["Plex Sans Greek", "Plex Sans Cyrillic"];
export const DISPLAY = ["Archivo", "Archivo Extended", ...OTHER_ALPHABETS];
/** Its digits are all of the same width, so that dates line up */
export const SANS = ["Plex Sans", "Plex Sans Extended", ...OTHER_ALPHABETS];

/** Signs the fonts do not have, as someone would write them by hand */
const REPLACED: Record<string, string> = { "→": "->", "⇒": "=>", "≤": "<=", "≥": ">=", "≈": "~", "⌀": "Ø" };
// Latin, Greek and Cyrillic letters, and the usual signs
const UNKNOWN =
  /[^\n\u0020-\u007e\u00a0-\u017f\u0370-\u03ff\u0400-\u045f\u2013\u2014\u2018-\u201e\u2022\u2026\u20ac\u2122]/gu;

/** Leaves out what would only be a random sign in the document, such as an emoji in the name of a task */
const toPrintable = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[→⇒≤≥≈⌀]/g, (sign) => REPLACED[sign] ?? "")
    .replace(/[\u2000-\u200a\u202f]/g, " ")
    .replace(/[\u2010-\u2012\u2212]/g, "-")
    .replace(UNKNOWN, "")
    .replace(/ {2,}/g, " ")
    .trim();

/** All that someone has typed in, with the signs the fonts have */
export const clean = <T>(value: T): T => {
  if (typeof value === "string") return toPrintable(value) as T;
  if (Array.isArray(value)) return value.map(clean) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clean(item)])) as T;
  return value;
};

/** The colours of the Schmidbaur design system */
export const COLOR = {
  red: "#bc0c11",
  ink: "#141517",
  dark: "#3c4046",
  text: "#555a61",
  muted: "#747a82",
  line: "#dcdfe2",
  strongLine: "#989ea6",
  white: "#ffffff",
};

/** What is still to come has the color of its phase as well, only much lighter */
export const getTint = (color: string) =>
  `#${[1, 3, 5]
    .map((at) => Math.round(255 - (255 - parseInt(color.slice(at, at + 2), 16)) * 0.3))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;

/** In points, 72 of them are an inch */
export const PAGE = { A4: { width: 842, height: 595 }, A3: { width: 1191, height: 842 } } as const;
/** The first page has little text, on a large sheet it is larger */
export const SUMMARY_ZOOM = { A4: 1, A3: 1.3 } as const;
export const MARGIN = 36;
export const HEADER = 74;
export const FOOTER = 42;

/** Between the edges of a page and what stands between header and footer */
export const PADDING = { top: HEADER + 18, bottom: FOOTER + 10 };

export const styles = StyleSheet.create({
  page: {
    fontFamily: SANS,
    fontSize: 9,
    color: COLOR.ink,
    backgroundColor: COLOR.white,
    paddingTop: PADDING.top,
    paddingBottom: PADDING.bottom,
    paddingHorizontal: MARGIN,
  },
  header: {
    position: "absolute",
    top: 24,
    left: MARGIN,
    right: MARGIN,
    height: HEADER - 24,
    flexDirection: "row",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: COLOR.ink,
  },
  footer: {
    position: "absolute",
    bottom: 20,
    left: MARGIN,
    right: MARGIN,
    height: FOOTER - 20,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    fontSize: 7.5,
    color: COLOR.text,
  },
  heading: { fontFamily: DISPLAY, fontWeight: 600, fontSize: 13, marginBottom: 8 },
  label: { fontSize: 8, color: COLOR.text },
  value: { fontSize: 9 },
});
