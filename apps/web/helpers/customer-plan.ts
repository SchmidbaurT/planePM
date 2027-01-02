/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { localText } from "@plane/i18n";
import type { TCustomerPlanChange } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";

/** In the words that are in the document as well */
export const describePlanChange = ({ name, kind, before, after }: TCustomerPlanChange) => {
  const day = (value: string | null) => (value ? (renderFormattedDate(value) ?? "") : "–");
  switch (kind) {
    case "added":
      return localText("{name}: new", { name });
    case "removed":
      return localText("{name}: dropped", { name });
    case "start":
      return localText("{name}, start: {before}, now {after}", { name, before: day(before), after: day(after) });
    case "end":
      return localText("{name}, end: {before}, now {after}", { name, before: day(before), after: day(after) });
    default:
      return localText("{name}: {before}, now {after}", { name, before: day(before), after: day(after) });
  }
};

/** What to tell when no PDF came back. Nothing has been saved then. */
export const getPlanError = (failure: unknown) => {
  const status = (failure as { response?: { status?: number } } | undefined)?.response?.status;
  if (status === 503)
    return localText("The PDF service does not answer. Nothing has been released. Please try again in a moment.");
  return localText("The PDF could not be created. Nothing has been released.");
};
