/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { localText } from "@plane/i18n";
import type { TCorrosionCategory, TProjectKind } from "@plane/types";

export const PROJECT_KINDS: TProjectKind[] = ["container", "crane_cabin", "cabinet", "other"];
export const CORROSION_CATEGORIES: TCorrosionCategory[] = ["C1", "C2", "C3", "C4", "C5", "CX"];

export const getProjectKindLabel = (kind: string) =>
  localText(
    { container: "Container", crane_cabin: "Crane cabin", cabinet: "Control cabinet", other: "Other" }[kind] ?? kind
  );

/** The colours that are used most, only as a preview on screen. Others are shown by their number alone. */
const RAL: Record<string, string> = {
  "1003": "#F9A800",
  "1004": "#E49E00",
  "1007": "#E88C00",
  "1015": "#E6D2B5",
  "1018": "#FACA30",
  "1021": "#F6B600",
  "1023": "#F7B500",
  "2004": "#E25303",
  "2008": "#ED6B21",
  "2009": "#DE5307",
  "3000": "#A72920",
  "3002": "#9B2321",
  "3003": "#861A22",
  "3020": "#BB1E10",
  "5002": "#00387B",
  "5003": "#1F3855",
  "5005": "#005387",
  "5010": "#004F7C",
  "5012": "#0089B6",
  "5015": "#007CB0",
  "5017": "#005B8C",
  "5018": "#058B8C",
  "5024": "#6093AC",
  "6005": "#0E4438",
  "6011": "#6C7C59",
  "6018": "#48A43F",
  "6024": "#008351",
  "6029": "#006F3D",
  "7001": "#8F999F",
  "7011": "#555D61",
  "7012": "#596163",
  "7015": "#51565C",
  "7016": "#383E42",
  "7021": "#2F3234",
  "7022": "#4B4D46",
  "7024": "#474A50",
  "7030": "#939388",
  "7032": "#B5B0A1",
  "7035": "#CBD0CC",
  "7037": "#7A7B7A",
  "7038": "#B0B0A9",
  "7040": "#9CA3A8",
  "7042": "#8F9695",
  "7044": "#B8B5AC",
  "7045": "#91969A",
  "7046": "#82898E",
  "7047": "#CFD0CF",
  "8017": "#45322E",
  "9001": "#E9E0D2",
  "9002": "#D7D5CB",
  "9003": "#ECECE7",
  "9005": "#0E0E10",
  "9006": "#A1A1A0",
  "9007": "#878581",
  "9010": "#F1ECE1",
  "9011": "#27292B",
  "9016": "#F1F0EA",
};

export const getRalColor = (ral: string): string | undefined => RAL[ral];
export const isRalNumber = (value: string) => value === "" || /^\d{4}$/.test(value);

const FIELD_LABELS: Record<string, string> = {
  customer: "Customer",
  number_switchgear: "Project number switchgear",
  number_systems: "Project number systems engineering",
  kind: "Kind of project",
  corrosion: "Corrosion protection",
  corrosion_note: "Note on corrosion protection",
  color_ral: "Colour (RAL)",
  color_note: "Note on the colour",
  approved: "Customer approval",
  approval_note: "Note on the approval",
};
export const getDetailLabel = (field: string) => localText(FIELD_LABELS[field] ?? field);

/** What a change in the history was, in words */
export const describeValue = (field: string, value: string) => {
  if (!value) return field === "approved" ? localText("open") : "–";
  if (field === "approved") return localText("approved");
  return field === "kind" ? getProjectKindLabel(value) : value;
};

/** Why the server has refused the details of a project */
export const getDetailsError = (failure: unknown): string => {
  const data = (failure as { response?: { data?: Record<string, string[]> } })?.response?.data ?? {};
  if (data.code?.[0] === "NUMBER_IN_USE") {
    const params = { label: getDetailLabel(data.field?.[0] ?? ""), project: data.project?.[0] ?? "" };
    return params.project
      ? localText("{label}: “{project}” already has this number.", params)
      : localText("{label}: another project already has this number.", params);
  }
  return localText("The change could not be saved. Please reload the page and try again.");
};
