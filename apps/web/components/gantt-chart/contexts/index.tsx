/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { createContext, useContext } from "react";
import type { TTimelineType } from "@plane/types";

export const TimeLineTypeContext = createContext<TTimelineType | undefined>(undefined);

/** Which dependencies are drawn: all, those of the row under the mouse, only what needs attention, or none. */
export type TDependencyMode = "all" | "hover" | "conflicts" | "none";

export const TimelineDependencyViewContext = createContext<{ mode: TDependencyMode }>({ mode: "all" });

export const useTimeLineType = () => {
  const timelineType = useContext(TimeLineTypeContext);
  return timelineType;
};
