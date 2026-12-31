/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Logo } from "./logo";
import { OWN_ICONS_LIST, OwnIconsList } from "./own-icons";

const labels = (query: string) => {
  const { unmount } = render(<OwnIconsList query={query} onChange={() => {}} activeColor="#000000" />);
  const found = screen.queryAllByRole("button").map((button) => button.getAttribute("aria-label"));
  unmount();
  return found;
};

describe("own icons", () => {
  it("are found by what they show", () => {
    expect(labels("Container")).toEqual(["Container"]);
    expect(labels("Kran")).toEqual(["Crane cabin"]);
    expect(labels("schalt")).toEqual(["Control cabinet"]);
    expect(labels("")).toHaveLength(OWN_ICONS_LIST.length);
    expect(labels("rocket")).toEqual([]);
  });

  it("are drawn as a logo, whatever kind of icons the others are", () => {
    for (const type of ["material", "lucide"] as const) {
      const logo = { in_use: "icon" as const, icon: { name: "schmidbaur_container", color: "#123456" } };
      const { container, unmount } = render(<Logo logo={logo} size={16} type={type} />);
      expect(container.querySelector("svg")?.style.width).toBe("16px");
      unmount();
    }
  });
});
