/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { SVGProps } from "react";
import { localText } from "@plane/i18n";

/** Our own line icons in the style of the others: a grid of 24, one colour, still clear at 16 px. */

const LINES = {
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function ContainerIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...LINES} {...props}>
      <rect x="2" y="5" width="20" height="14" rx="1" />
      <path d="M7 9v6M12 9v6M17 9v6" />
    </svg>
  );
}

export function CraneCabinIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...LINES} {...props}>
      <path d="M3 3h18M10 3v4M4 7h11l5 8v6H4z" />
      <path d="M4 15h16M11 7v8" />
    </svg>
  );
}

export function ControlCabinetIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...LINES} {...props}>
      <rect x="4" y="2" width="16" height="18" rx="1" />
      <path d="M12 2v18M9 10v3M15 10v3M7 20v2M17 20v2" />
    </svg>
  );
}

export const OWN_ICONS_LIST = [
  {
    name: "schmidbaur_container",
    element: ContainerIcon,
    getLabel: () => localText("Container"),
    keywords: "container box",
  },
  {
    name: "schmidbaur_crane_cabin",
    element: CraneCabinIcon,
    getLabel: () => localText("Crane cabin"),
    keywords: "krankabine crane cabin",
  },
  {
    name: "schmidbaur_cabinet",
    element: ControlCabinetIcon,
    getLabel: () => localText("Control cabinet"),
    keywords: "schaltschrank control cabinet switchgear",
  },
];

export const getOwnIcon = (name: string | undefined) => OWN_ICONS_LIST.find((icon) => icon.name === name);

/** Before the others in the list of icons */
export function OwnIconsList({
  query,
  onChange,
  activeColor,
}: {
  query: string;
  onChange: (value: { name: string; color: string }) => void;
  activeColor: string;
}) {
  const words = query.trim().toLowerCase();
  return OWN_ICONS_LIST.filter(({ keywords }) => keywords.includes(words)).map(
    ({ name, getLabel, element: IconElement }) => (
      <button
        key={name}
        type="button"
        title={getLabel()}
        aria-label={getLabel()}
        className="grid h-9 w-9 place-items-center rounded-sm hover:bg-layer-1"
        onClick={() => onChange({ name, color: activeColor })}
      >
        <IconElement aria-hidden="true" style={{ color: activeColor }} className="size-5" />
      </button>
    )
  );
}
