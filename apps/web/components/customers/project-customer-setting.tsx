/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId, useState } from "react";
import { observer } from "mobx-react";
import { Switch } from "@makeplane/propel/components/switch";
import { setToast } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import type { TProjectProfileInput } from "@plane/types";
import { SettingsBoxedControlItem } from "@/components/settings/boxed-control-item";
import { useProjectProfile } from "@/hooks/store/use-project-profile";
import { CustomerDialog } from "./customer-dialog";
import { CustomerSelect } from "./customer-select";

type Props = { workspaceSlug: string; projectId: string };

/** Which customer the project is for, and whether its logo stands for the project. */
export const ProjectCustomerSetting = observer(function ProjectCustomerSetting({ workspaceSlug, projectId }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const { getProfile, getCustomerOf, updateProfile, isLoaded } = useProjectProfile();
  const [isAdding, setIsAdding] = useState(false);
  const profile = getProfile(projectId);
  const customer = getCustomerOf(projectId);
  const save = async (data: TProjectProfileInput) => {
    try {
      await updateProfile(workspaceSlug, projectId, data);
    } catch {
      setToast({
        type: "error",
        title: t("error"),
        message: localText("The change could not be saved. Please reload the page and try again."),
      });
    }
  };
  return (
    <div className="mt-10">
      <SettingsBoxedControlItem
        title={<span id={id}>{localText("Customer")}</span>}
        description={localText("Its logo is shown wherever the project is, as soon as the customer has one.")}
        control={
          <CustomerSelect
            labelledBy={id}
            value={profile.customer_id}
            isDisabled={!isLoaded}
            onChange={(customer_id) => void save({ customer_id })}
            onAdd={() => setIsAdding(true)}
          />
        }
        footer={
          customer?.logo_url && (
            <label className="flex items-center justify-between gap-3 text-13">
              {localText("Show the logo of the customer instead of the project symbol")}
              <Switch
                size="sm"
                checked={profile.uses_customer_logo}
                onCheckedChange={(uses_customer_logo) => void save({ uses_customer_logo })}
              />
            </label>
          )
        }
      />
      {isAdding && (
        <CustomerDialog
          workspaceSlug={workspaceSlug}
          onSaved={({ id: customer_id }) => void save({ customer_id })}
          onClose={() => setIsAdding(false)}
        />
      )}
    </div>
  );
});
