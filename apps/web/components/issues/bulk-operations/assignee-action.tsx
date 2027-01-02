/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { sortBy } from "lodash-es";
import { observer } from "mobx-react";
import useSWR from "swr";
import { Button } from "@makeplane/propel/components/button";
import { MembersOutline } from "@makeplane/propel/icons";
import { localText, useTranslation } from "@plane/i18n";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { useMember } from "@/hooks/store/use-member";
import { ActionPopover } from "./action-popover";

type Props = {
  workspaceSlug: string;
  projectId: string;
  disabled: boolean;
  onAdd: (ids: string[]) => void;
  onReplace: (ids: string[]) => void;
};

export const AssigneeAction = observer(function AssigneeAction(props: Props) {
  const { workspaceSlug, projectId, disabled, onAdd, onReplace } = props;
  const { t } = useTranslation();
  const {
    getUserDetails,
    project: { getProjectMemberIds, fetchProjectMembers },
  } = useMember();
  const [isOpen, setIsOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const memberIds = getProjectMemberIds(projectId, false);
  useSWR(isOpen && !memberIds ? ["bulk-members", workspaceSlug, projectId] : null, () =>
    fetchProjectMembers(workspaceSlug, projectId)
  );
  const members = sortBy(
    (memberIds ?? []).map((id) => ({ id, name: getUserDetails(id)?.display_name ?? "" })).filter(({ name }) => name),
    ({ name }) => name.toLowerCase()
  );

  const finish = (action: (ids: string[]) => void, ids: string[]) => {
    setIsOpen(false);
    setPicked([]);
    action(ids);
  };

  return (
    <ActionPopover
      icon={<MembersOutline className="size-4" />}
      label={t("common.assignees")}
      disabled={disabled}
      isOpen={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) setPicked([]);
      }}
    >
      <div className="w-64 space-y-3">
        <ul className="max-h-60 overflow-y-auto">
          {members.map(({ id, name }) => (
            <li key={id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1.5 text-13 hover:bg-layer-1">
                <input
                  type="checkbox"
                  checked={picked.includes(id)}
                  onChange={(event) =>
                    setPicked(event.target.checked ? [...picked, id] : picked.filter((other) => other !== id))
                  }
                />
                <ButtonAvatars showTooltip userIds={id} />
                <span className="truncate">{name}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            stretch="auto"
            label={localText("Replace")}
            disabled={picked.length === 0}
            onClick={() => finish(onReplace, picked)}
          />
          <Button
            variant="secondary"
            size="sm"
            stretch="auto"
            label={localText("Add to them")}
            disabled={picked.length === 0}
            onClick={() => finish(onAdd, picked)}
          />
        </div>
        <button type="button" className="text-12 text-secondary hover:underline" onClick={() => finish(onReplace, [])}>
          {localText("Remove everyone")}
        </button>
      </div>
    </ActionPopover>
  );
});
