/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { fitInto } from "./logo-image";

describe("size of a logo", () => {
  it.each([
    ["wide", 2000, 500, { width: 512, height: 128 }],
    ["high", 100, 1024, { width: 50, height: 512 }],
    ["small ones are not blown up", 40, 20, { width: 40, height: 20 }],
    ["a drawing without a size", 0, 0, { width: 512, height: 512 }],
    ["a thin line keeps a pixel", 5000, 1, { width: 512, height: 1 }],
  ])("%s", (_, width, height, expected) => expect(fitInto(width, height, 512)).toEqual(expected));
});
