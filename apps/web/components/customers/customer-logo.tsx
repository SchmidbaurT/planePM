/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Building2 } from "lucide-react";
import type { TCustomer } from "@plane/types";
import { cn, getFileURL } from "@plane/utils";

type Props = { customer: Pick<TCustomer, "logo_url"> | undefined; className?: string };

/** Fitted onto a light ground, as most logos are made for white paper and come in every shape. */
export function CustomerLogo({ customer, className }: Props) {
  const url = customer?.logo_url && getFileURL(customer.logo_url);
  return (
    <span
      className={cn(
        "grid h-9 w-16 shrink-0 place-items-center overflow-hidden rounded-sm border border-subtle",
        url ? "bg-white" : "bg-layer-1 text-tertiary",
        className
      )}
    >
      {url ? <img src={url} alt="" className="h-full w-full object-contain p-1" /> : <Building2 size={16} />}
    </span>
  );
}
