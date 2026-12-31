/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type Logo = {
  in_use: "emoji" | "icon" | "image";
  emoji?: {
    value?: string;
    url?: string;
  };
  icon?: {
    name?: string;
    color?: string;
    background_color?: string;
  };
  /** Set by the app for projects that show the logo of their customer, never saved */
  image?: {
    url: string;
    name: string;
  };
};

/** @deprecated Use Logo instead. */
export type TLogoProps = Logo;
