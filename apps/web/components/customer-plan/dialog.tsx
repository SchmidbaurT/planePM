/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText, useTranslation } from "@plane/i18n";
import type { TCustomerPlanOptions, TCustomerPlanOverview } from "@plane/types";
import { planningInputClass } from "@/components/project/view-controls";
import { describePlanChange, getPlanError } from "@/helpers/customer-plan";
import { useUserPermissions } from "@/hooks/store/user";
import { customerPlanService } from "@/services/customer-plan.service";
import { CustomerPlanOptions } from "./options";
import { ReleasedPlans } from "./released-plans";

type Props = { workspaceSlug: string; projectId: string; onClose: () => void };

/** The schedule as a PDF for the customer: choose what is in it, look at a draft, release it as a revision. */
export function CustomerPlanDialog({ workspaceSlug, projectId, onClose }: Props) {
  const { t } = useTranslation();
  const [isBusy, setIsBusy] = useState(false);
  const { data, error, mutate } = useSWR(
    ["customer-plans", workspaceSlug, projectId],
    () => customerPlanService.overview(workspaceSlug, projectId),
    // The dates may have changed since the last time, but not while someone is writing here
    { revalidateOnFocus: false, dedupingInterval: 0 }
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isBusy) onClose();
      }}
    >
      <DialogContent size="lg">
        <DialogMain>
          <DialogHeader>
            <DialogTitle>{localText("Schedule for the customer")}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            {error && !data && <p className="text-13 text-danger-primary">{t("planning.error")}</p>}
            {!error && !data && <p className="text-13 text-secondary">{t("loading")}</p>}
            {data && (
              <PlanForm
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                overview={data}
                isBusy={isBusy}
                onBusy={setIsBusy}
                onReload={async () => void (await mutate())}
                onClose={onClose}
              />
            )}
          </DialogBody>
        </DialogMain>
      </DialogContent>
    </Dialog>
  );
}

type FormProps = Props & {
  overview: TCustomerPlanOverview;
  isBusy: boolean;
  onBusy: (isBusy: boolean) => void;
  onReload: () => Promise<void>;
};

const PlanForm = observer(function PlanForm(props: FormProps) {
  const { workspaceSlug, projectId, overview, isBusy, onBusy, onReload, onClose } = props;
  const { t } = useTranslation();
  const { allowPermissions } = useUserPermissions();
  const [options, setOptions] = useState<TCustomerPlanOptions>(overview.options);
  const [reason, setReason] = useState("");
  const [companyLine, setCompanyLine] = useState(overview.company_line);
  const [message, setMessage] = useState<string>();
  const [released, setReleased] = useState<string>();
  const isAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE, workspaceSlug);
  const last = overview.plans[0];

  const run = async (action: () => Promise<void>) => {
    onBusy(true);
    setMessage(undefined);
    setReleased(undefined);
    try {
      if (companyLine.trim() !== overview.company_line)
        await customerPlanService.saveCompanyLine(workspaceSlug, companyLine);
      await action();
    } catch (failure) {
      setMessage(getPlanError(failure));
    } finally {
      onBusy(false);
    }
  };

  const preview = () => {
    // Opened at once, browsers block a window that only comes after waiting
    const tab = window.open("", "_blank");
    return run(async () => {
      try {
        const file = await customerPlanService.preview(workspaceSlug, projectId, options, reason);
        const url = URL.createObjectURL(file);
        if (tab) tab.location.href = url;
        else window.location.assign(url);
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (failure) {
        tab?.close();
        throw failure;
      }
    });
  };

  const release = () =>
    run(async () => {
      const plan = await customerPlanService.release(workspaceSlug, projectId, options, reason);
      setReason("");
      setReleased(plan.revision);
      await onReload();
    });

  return (
    <div className="space-y-5">
      <fieldset disabled={isBusy} className="space-y-4">
        <CustomerPlanOptions overview={overview} options={options} onChange={setOptions} />
        {last && (
          <div className="space-y-2 rounded-lg border border-subtle p-3 text-13">
            <p className="font-medium">
              {overview.changes.length > 0
                ? localText("Changed since revision {revision}", { revision: last.revision })
                : localText("No dates have changed since revision {revision}", { revision: last.revision })}
            </p>
            {overview.changes.length > 0 && (
              <ul className="max-h-32 space-y-0.5 overflow-y-auto text-secondary">
                {overview.changes.map((change) => (
                  <li key={`${change.kind}-${change.name}`}>{describePlanChange(change)}</li>
                ))}
              </ul>
            )}
            <label className="flex flex-col gap-1">
              {localText("Reason, the customer can read it")}
              <input
                type="text"
                className={planningInputClass}
                maxLength={300}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          </div>
        )}
        {isAdmin ? (
          <label className="flex flex-col gap-1 text-13">
            {localText("Line at the bottom of every page, the same for all projects")}
            <input
              type="text"
              className={planningInputClass}
              maxLength={300}
              placeholder={localText("Company, address, phone, website")}
              value={companyLine}
              onChange={(event) => setCompanyLine(event.target.value)}
            />
          </label>
        ) : (
          !overview.company_line && (
            <p className="text-12 text-secondary">
              {localText("The line with your address is still empty. An administrator can enter it here.")}
            </p>
          )
        )}
      </fieldset>
      <p className="text-12 text-secondary">
        {localText(
          "Notes, buffers, suppliers, warnings and the names of colleagues are never in it. Only the project lead is named."
        )}
      </p>
      {message && (
        <p role="alert" className="text-13 text-danger-primary">
          {message}
        </p>
      )}
      {released && (
        <p role="status" className="text-13 text-success-primary">
          {localText("Revision {revision} has been released. You find it below.", { revision: released })}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          size="md"
          stretch="auto"
          label={t("close")}
          disabled={isBusy}
          onClick={onClose}
        />
        <Button
          type="button"
          variant="secondary"
          size="md"
          stretch="auto"
          label={localText("Look at the draft")}
          disabled={isBusy}
          onClick={() => void preview()}
        />
        <Button
          type="button"
          variant="primary"
          size="md"
          stretch="auto"
          label={
            isBusy
              ? localText("Creating the PDF")
              : localText("Release as revision {revision}", { revision: overview.next_revision })
          }
          disabled={isBusy}
          onClick={() => void release()}
        />
      </div>
      <ReleasedPlans workspaceSlug={workspaceSlug} projectId={projectId} plans={overview.plans} />
    </div>
  );
});
