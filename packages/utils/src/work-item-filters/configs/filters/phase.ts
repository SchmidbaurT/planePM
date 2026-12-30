/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import type { TFilterProperty, TPhase } from "@plane/types";
import { COLLECTION_OPERATOR, EQUALITY_OPERATOR } from "@plane/types";
// local imports
import type { IFilterIconConfig, TCreateFilterConfig, TCreateFilterConfigParams } from "../../../rich-filters";
import { createFilterConfig, createOperatorConfigEntry, getMultiSelectConfig } from "../../../rich-filters";

export type TCreatePhaseFilterParams = TCreateFilterConfigParams & IFilterIconConfig<TPhase> & { phases: TPhase[] };

export const getPhaseFilterConfig =
  <P extends TFilterProperty>(key: P): TCreateFilterConfig<P, TCreatePhaseFilterParams> =>
  (params: TCreatePhaseFilterParams) =>
    createFilterConfig<P>({
      id: key,
      label: key, // replaced by the translated label in params
      ...params,
      icon: params.filterIcon,
      supportedOperatorConfigsMap: new Map([
        createOperatorConfigEntry(COLLECTION_OPERATOR.IN, params, (updatedParams) =>
          getMultiSelectConfig<TPhase, string, TPhase>(
            {
              items: updatedParams.phases,
              getId: (phase) => phase.id,
              getLabel: (phase) => phase.name,
              getValue: (phase) => phase.id,
              getIconData: (phase) => phase,
            },
            { singleValueOperator: EQUALITY_OPERATOR.EXACT, ...updatedParams },
            { ...updatedParams }
          )
        ),
      ]),
    });
