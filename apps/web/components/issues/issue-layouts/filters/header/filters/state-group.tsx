/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { localText } from "@plane/i18n";
import { observer } from "mobx-react";
import { STATE_GROUPS } from "@plane/constants";
import { StateGroupIcon } from "@plane/blocks/icons";
// components
import { FilterSubmenu } from "@/components/common/filters/filter-submenu";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string) => void;
};

const STATE_GROUP_OPTIONS = Object.values(STATE_GROUPS).map((stateGroup) => ({
  value: stateGroup.key,
  title: stateGroup.label,
  icon: <StateGroupIcon stateGroup={stateGroup.key} />,
}));

export const FilterStateGroup = observer(function FilterStateGroup(props: Props) {
  const { appliedFilters, handleUpdate } = props;

  return (
    <FilterSubmenu
      label={localText("State group")}
      options={STATE_GROUP_OPTIONS.map(({ value, title, icon }) => ({ value, label: localText(title), icon }))}
      appliedFilters={appliedFilters}
      onToggle={handleUpdate}
    />
  );
});
