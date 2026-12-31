/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { getOwnIcon } from "@plane/blocks/emoji-icon-picker";
import type { TLogoProps, TProjectKind } from "@plane/types";

const ICONS: Record<string, string> = {
  container: "schmidbaur_container",
  crane_cabin: "schmidbaur_crane_cabin",
  cabinet: "schmidbaur_cabinet",
};
/** Clear on a light and on a dark ground */
const COLOR = "#6d7b8a";

export const getKindIcon = (kind: string) => getOwnIcon(ICONS[kind])?.element;

/** The symbol of a project of this kind, for as long as nobody has chosen another one */
export const getKindLogo = (kind: TProjectKind | "" | undefined): TLogoProps | undefined =>
  kind && ICONS[kind] ? { in_use: "icon", icon: { name: ICONS[kind], color: COLOR } } : undefined;

/** Whether the symbol follows the kind of project, and is changed along with it */
export const isKindLogo = (logo: TLogoProps | undefined) =>
  logo?.in_use === "icon" && Object.values(ICONS).includes(logo.icon?.name ?? "") && logo.icon?.color === COLOR;
