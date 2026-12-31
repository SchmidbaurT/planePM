/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import type { TExecution, TFilterProperty } from "@plane/types";
import { COLLECTION_OPERATOR, EQUALITY_OPERATOR } from "@plane/types";
// local imports
import type { IFilterIconConfig, TCreateFilterConfig, TCreateFilterConfigParams } from "../../../rich-filters";
import { createFilterConfig, createOperatorConfigEntry, getMultiSelectConfig } from "../../../rich-filters";

export type TCreateExecutionFilterParams = TCreateFilterConfigParams &
  IFilterIconConfig<TExecution> & {
    options: { key: TExecution; label: string }[];
  };

/** Filter for work done in the own company or by a supplier. */
export const getExecutionFilterConfig =
  <P extends TFilterProperty>(key: P): TCreateFilterConfig<P, TCreateExecutionFilterParams> =>
  (params: TCreateExecutionFilterParams) =>
    createFilterConfig<P>({
      id: key,
      label: key, // replaced by the translated label in params
      ...params,
      icon: params.filterIcon,
      supportedOperatorConfigsMap: new Map([
        createOperatorConfigEntry(COLLECTION_OPERATOR.IN, params, (updatedParams) =>
          getMultiSelectConfig<{ key: TExecution; label: string }, TExecution, TExecution>(
            {
              items: updatedParams.options,
              getId: (option) => option.key,
              getLabel: (option) => option.label,
              getValue: (option) => option.key,
              getIconData: (option) => option.key,
            },
            { singleValueOperator: EQUALITY_OPERATOR.EXACT, ...updatedParams },
            { ...updatedParams }
          )
        ),
      ]),
    });
