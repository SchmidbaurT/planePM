/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TIssue } from "@plane/types";
import { toLocalISODate } from "@/helpers/deadline";

/** Thin stripes across the bar of external work, so that it differs from the own work without a colour of its own */
export const EXTERNAL_STRIPES =
  "repeating-linear-gradient(135deg, transparent 0 5px, color-mix(in srgb, currentColor 15%, transparent) 5px 7px)";

export const isOverdue = (day: string | null | undefined, today = toLocalISODate(new Date())) => !!day && day < today;

/** The day someone has to ask at the supplier: when it should be back, or done if nothing is known about that */
export const getExternalDue = (issue: Pick<TIssue, "target_date" | "returns_on">) => {
  const days = [issue.target_date, issue.returns_on].filter((day) => !!day) as string[];
  return days.length > 0 ? days.reduce((first, day) => (day < first ? day : first)) : null;
};
