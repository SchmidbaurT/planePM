/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { localText } from "@plane/i18n";
import type { TIssueIdentifierProps } from "@plane/types";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useOutlineNumber } from "@/hooks/use-outline-number";
import { IdentifierText } from "@/components/issues/issue-detail/identifier-text";

export const IssueIdentifier = observer(function IssueIdentifier(props: TIssueIdentifierProps) {
  const { projectId, variant, size, displayProperties, enableClickToCopyIdentifier = false } = props;
  const { isCompact = false } = props;
  // store hooks
  const { getProjectIdentifierById } = useProject();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  // Determine if the component is using store data or not
  const isUsingStoreData = "issueId" in props;
  // derived values
  const issue = isUsingStoreData ? getIssueById(props.issueId) : null;
  const projectIdentifier = isUsingStoreData ? getProjectIdentifierById(projectId) : props.projectIdentifier;
  const issueSequenceId = isUsingStoreData ? issue?.sequence_id : props.issueSequenceId;
  const identifier = `${projectIdentifier}-${issueSequenceId}`;
  const known = useOutlineNumber(projectId, isUsingStoreData ? props.issueId : props.numberOf);
  const number = (displayProperties?.outline_number ?? true) ? known : undefined;
  const isIdShown = displayProperties ? displayProperties.key : true;
  const shouldRenderIssueID = isIdShown && !(isCompact && number);

  if (!shouldRenderIssueID && !number) return null;

  return (
    <div className="flex shrink-0 items-center space-x-2">
      {number && (
        <span
          className="min-w-6 text-caption-md-medium whitespace-nowrap text-primary tabular-nums"
          title={`${isIdShown ? `${identifier}\n` : ""}${localText("Changes when tasks are moved. Use the ID to refer to a task for good.")}`}
        >
          {number}
        </span>
      )}
      {shouldRenderIssueID && (
        <IdentifierText
          identifier={identifier}
          enableClickToCopyIdentifier={enableClickToCopyIdentifier}
          variant={variant}
          size={size}
          isSmall={!!number}
        />
      )}
    </div>
  );
});
