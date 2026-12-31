/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Guests only get the name and the logo. */
export type TCustomer = {
  id: string;
  name: string;
  is_active: boolean;
  logo_url: string | null;
  /** The number in SAP, as text because of leading zeros */
  number?: string;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  note?: string;
  project_count?: number;
};

/** Our own details of a project. A project that has none yet is missing from the list. */
export type TProjectProfile = {
  project_id: string;
  customer_id: string | null;
  uses_customer_logo: boolean;
};
