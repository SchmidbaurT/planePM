/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import type { TIssue } from "@plane/types";
import { ProgressSelect } from "@/components/issues/progress/progress-select";

type Props = {
  issue: TIssue;
  onClose: () => void;
  onChange: (issue: TIssue, data: Partial<TIssue>, updates: unknown) => void;
  disabled: boolean;
};

export const SpreadsheetProgressColumn = observer(function SpreadsheetProgressColumn(props: Props) {
  const { issue, onChange, disabled, onClose } = props;

  return (
    <div className="h-11 border-b-[0.5px] border-subtle">
      <ProgressSelect
        issue={issue}
        onChange={(data) =>
          onChange(issue, data, { changed_property: "progress", change_details: data.progress ?? null })
        }
        disabled={disabled}
        // `.clickable` is what the table's keyboard navigation clicks on Enter / Space in a focused cell.
        className="clickable h-full"
        onClose={onClose}
        variant="table-cell"
      />
    </div>
  );
});
