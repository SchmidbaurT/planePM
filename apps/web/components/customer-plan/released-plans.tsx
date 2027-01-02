/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Download } from "lucide-react";
import { localText } from "@plane/i18n";
import type { TCustomerPlan } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { describePlanChange } from "@/helpers/customer-plan";
import { customerPlanService } from "@/services/customer-plan.service";

type Props = { workspaceSlug: string; projectId: string; plans: TCustomerPlan[] };

/** Every schedule the customer has got, exactly as it was then */
export function ReleasedPlans({ workspaceSlug, projectId, plans }: Props) {
  if (plans.length === 0) return null;
  const getUrl = (id: string, isDownload?: boolean) =>
    customerPlanService.getFileUrl(workspaceSlug, projectId, id, isDownload);
  return (
    <section className="space-y-2 text-13">
      <h3 className="font-medium">{localText("Released so far")}</h3>
      <ul className="max-h-60 divide-y divide-subtle overflow-y-auto rounded-lg border border-subtle">
        {plans.map((plan) => (
          <li key={plan.id} className="flex items-start gap-3 px-3 py-2">
            <div className="min-w-0 flex-1">
              <a
                href={getUrl(plan.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-primary hover:underline"
              >
                {localText("Revision {revision}", { revision: plan.revision })}
              </a>
              <span className="ml-2 text-12 text-tertiary">
                {renderFormattedDate(plan.created_at)}, {plan.created_by_name}
              </span>
              {plan.reason && <p className="break-words text-secondary">{plan.reason}</p>}
              {plan.changes.length > 0 && (
                <p className="text-12 text-tertiary" title={plan.changes.map(describePlanChange).join("\n")}>
                  {localText("Changed dates: {count}", { count: plan.changes.length })}
                </p>
              )}
            </div>
            <a
              href={getUrl(plan.id, true)}
              className="rounded p-1 text-secondary hover:bg-layer-1 hover:text-primary"
              aria-label={localText("Download {file}", { file: plan.file_name })}
              title={localText("Download {file}", { file: plan.file_name })}
            >
              <Download size={15} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
