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
  /** Each of the two companies has a number of its own for the project */
  number_switchgear: string;
  number_systems: string;
  kind: TProjectKind | "";
  /** Category according to ISO 12944 */
  corrosion: TCorrosionCategory | "";
  corrosion_note: string;
  /** Only the four digits */
  color_ral: string;
  color_note: string;
  /** When the customer has approved, filled in by the server */
  approved_at: string | null;
  approved_by_name: string | null;
  approval_note: string;
};

export type TProjectKind = "container" | "crane_cabin" | "cabinet" | "other";
export type TCorrosionCategory = "C1" | "C2" | "C3" | "C4" | "C5" | "CX";

export type TProjectProfileInput = Partial<
  Omit<TProjectProfile, "project_id" | "approved_at" | "approved_by_name"> & { is_approved: boolean }
>;

export type TProjectChange = {
  id: number;
  field: string;
  before: string;
  after: string;
  actor_name: string;
  created_at: string;
};
