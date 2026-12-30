/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import type { TFilterProperty } from "@plane/types";
import { COLLECTION_OPERATOR, EQUALITY_OPERATOR } from "@plane/types";
// local imports
import type { IFilterIconConfig, TCreateFilterConfig, TCreateFilterConfigParams } from "../../../rich-filters";
import { createFilterConfig, createOperatorConfigEntry, getMultiSelectConfig } from "../../../rich-filters";

export type TProgressGroup = "not_started" | "in_progress" | "completed";

export type TCreateProgressFilterParams = TCreateFilterConfigParams &
  IFilterIconConfig<TProgressGroup> & {
    groups: { key: TProgressGroup; label: string }[];
  };

/** Filter for work items at 0 %, in between, or at 100 %. */
export const getProgressFilterConfig =
  <P extends TFilterProperty>(key: P): TCreateFilterConfig<P, TCreateProgressFilterParams> =>
  (params: TCreateProgressFilterParams) =>
    createFilterConfig<P>({
      id: key,
      label: key, // replaced by the translated label in params
      ...params,
      icon: params.filterIcon,
      supportedOperatorConfigsMap: new Map([
        createOperatorConfigEntry(COLLECTION_OPERATOR.IN, params, (updatedParams) =>
          getMultiSelectConfig<{ key: TProgressGroup; label: string }, TProgressGroup, TProgressGroup>(
            {
              items: updatedParams.groups,
              getId: (group) => group.key,
              getLabel: (group) => group.label,
              getValue: (group) => group.key,
              getIconData: (group) => group.key,
            },
            { singleValueOperator: EQUALITY_OPERATOR.EXACT, ...updatedParams },
            { ...updatedParams }
          )
        ),
      ]),
    });
