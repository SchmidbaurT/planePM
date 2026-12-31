/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IIssueDisplayProperties } from "../view-props";

export type TIssueIdentifierSize = "xs" | "sm" | "md" | "lg";

export type TIdentifierTextVariant = "default" | "secondary" | "tertiary" | "primary" | "primary-subtle" | "success";

export type TIssueIdentifierBaseProps = {
  projectId: string;
  size?: TIssueIdentifierSize;
  variant?: TIdentifierTextVariant;
  displayProperties?: IIssueDisplayProperties | undefined;
  enableClickToCopyIdentifier?: boolean;
  /** Where there is little room only the number is shown, and the ID as its tooltip */
  isCompact?: boolean;
};

export type TIssueIdentifierFromStore = TIssueIdentifierBaseProps & {
  issueId: string;
};

export type TIssueIdentifierWithDetails = TIssueIdentifierBaseProps & {
  /** For the number, which is left out without it */
  numberOf?: string;
  issueTypeId?: string | null;
  projectIdentifier: string;
  issueSequenceId: string | number;
};

export type TIssueIdentifierProps = TIssueIdentifierFromStore | TIssueIdentifierWithDetails;

export type TIssueTypeIdentifier = {
  issueTypeId: string;
  size?: TIssueIdentifierSize;
};

export type TIdentifierTextProps = {
  identifier: string;
  /** Behind the number */
  isSmall?: boolean;
  enableClickToCopyIdentifier?: boolean;
  size?: TIssueIdentifierSize;
  variant?: TIdentifierTextVariant;
};
