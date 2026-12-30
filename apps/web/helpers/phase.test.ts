/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { getContrastRatio, hexToRgb } from "@plane/utils";
import { getTextColor, isTooSimilar, PHASE_COLORS, RESERVED_RED } from "./phase";

describe("colours of phases", () => {
  it("offers only colours that can be told apart, from the reserved red too", () => {
    const similar = PHASE_COLORS.flatMap((first, index) =>
      [...PHASE_COLORS.slice(index + 1), RESERVED_RED]
        .filter((second) => isTooSimilar(first, second))
        .map((second) => `${first} ${second}`)
    );
    expect(similar).toEqual([]);
  });

  it("notices colours that are easily mixed up", () => {
    expect(isTooSimilar("#1256C6", "#1a5fd0")).toBe(true);
    expect(isTooSimilar("#E04848", RESERVED_RED)).toBe(true);
  });

  it("writes on every colour so that it can be read", () => {
    for (const color of PHASE_COLORS)
      expect(getContrastRatio(hexToRgb(color), hexToRgb(getTextColor(color)))).toBeGreaterThanOrEqual(4.5);
    expect(getTextColor("#F0CC18")).not.toBe(getTextColor("#47137E"));
  });
});
