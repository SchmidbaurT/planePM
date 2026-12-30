/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { ISSUE_PRIORITIES, STATE_GROUPS } from "@plane/constants";
import { localText } from "@plane/i18n";
import type { TSupportedFilterFieldConfigs, IFilterOption, TFilterValue } from "@plane/types";

type TLoadOptionsProps<V extends TFilterValue> = {
  config: TSupportedFilterFieldConfigs<V>;
  setOptions: (options: IFilterOption<V>[]) => void;
  setLoading?: (loading: boolean) => void;
};

export const loadOptions = async <V extends TFilterValue>(props: TLoadOptionsProps<V>) => {
  const { config, setOptions, setLoading } = props;

  // if the config has a getOptions function, load the options
  if ("getOptions" in config && typeof config.getOptions === "function") {
    setLoading?.(true);
    try {
      const result = await config.getOptions();
      setOptions(result);
    } catch (error) {
      console.error("Failed to load options:", error);
    } finally {
      setLoading?.(false);
    }
  }
};

const FIXED_VALUES = new Set<unknown>([
  ...ISSUE_PRIORITIES.map((priority) => priority.key),
  ...Object.keys(STATE_GROUPS),
]);

/** Priorities and state groups in the chosen language. Names that users have given, such as labels, stay as they are. */
export const localOptionLabel = <V extends TFilterValue>(option: IFilterOption<V>): string =>
  FIXED_VALUES.has(option.value) ? localText(option.label) : option.label;
