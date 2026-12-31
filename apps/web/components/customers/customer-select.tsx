/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { localText } from "@plane/i18n";
import { useProjectProfile } from "@/hooks/store/use-project-profile";

const NEW = "new";

type Props = {
  id?: string;
  labelledBy?: string;
  value: string | null;
  isDisabled?: boolean;
  className?: string;
  onChange: (customerId: string | null) => void;
  onAdd: () => void;
};

export const CustomerSelect = observer(function CustomerSelect(props: Props) {
  const { id, labelledBy, value, isDisabled, onChange, onAdd, className } = props;
  const { customers } = useProjectProfile();
  return (
    <select
      id={id}
      className={className ?? "max-w-60 rounded-md border border-subtle bg-surface-1 px-2 py-1.5 text-13"}
      aria-labelledby={labelledBy}
      value={value ?? ""}
      disabled={isDisabled}
      onChange={(event) => (event.target.value === NEW ? onAdd() : onChange(event.target.value || null))}
    >
      <option value="">{localText("No customer")}</option>
      {customers
        // One that is inactive by now is still the customer of this project
        .filter((customer) => customer.is_active || customer.id === value)
        .map((customer) => (
          <option key={customer.id} value={customer.id}>
            {customer.name}
          </option>
        ))}
      <option value={NEW}>{localText("+ New customer")}</option>
    </select>
  );
});
