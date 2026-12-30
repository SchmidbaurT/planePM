/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { getContrastRatio, hexToRgb } from "@plane/utils";

const DARK = "#1C2024";
const LIGHT = "#FFFFFF";

/** Kept for delivery dates, errors and blocked work */
export const RESERVED_RED = "#D14343";

/** Offered for phases. The first ten are the ones of the standard phases, no two of them are too similar. */
export const PHASE_COLORS = [
  "#8C9BA7",
  "#1256C6",
  "#7BDEF6",
  "#47137E",
  "#F67408",
  "#EC4FEF",
  "#F0CC18",
  "#36B05D",
  "#116A69",
  "#4F2D19",
  "#A6E22E",
  "#9B72F2",
];

/** Dark or white, whichever can be read better on the colour */
export const getTextColor = (color: string) => {
  const background = hexToRgb(color);
  return getContrastRatio(background, hexToRgb(DARK)) >= getContrastRatio(background, hexToRgb(LIGHT)) ? DARK : LIGHT;
};

const toOklab = (color: string) => {
  const { r, g, b } = hexToRgb(color);
  const [red, green, blue] = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

/** How different two colours look, from 0 for the same to about 1 for black and white (distance in OKLab) */
export const getColorDistance = (first: string, second: string) => {
  const [a, b] = [toOklab(first), toOklab(second)];
  return Math.hypot(...a.map((value, index) => value - b[index]));
};

/** Below this, bars next to each other are easily mixed up. The standard phases are at least 0.14 apart. */
const TOO_SIMILAR = 0.1;

export const isTooSimilar = (first: string, second: string) => getColorDistance(first, second) < TOO_SIMILAR;
