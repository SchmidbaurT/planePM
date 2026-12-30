/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { brandMark } from "../brand";

export function BrandSpinner({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="schmidbaur-loader" role="status" aria-label={label}>
      <img src={brandMark} width={192} height={192} alt="" aria-hidden="true" />
    </div>
  );
}
