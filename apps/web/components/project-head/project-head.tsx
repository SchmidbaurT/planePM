/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { CheckCircle2, Circle, FileText, Pencil } from "lucide-react";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText } from "@plane/i18n";
import { cn, renderFormattedDate } from "@plane/utils";
import { CustomerPlanDialog } from "@/components/customer-plan/dialog";
import { CustomerLogo } from "@/components/customers/customer-logo";
import { getDetailLabel, getProjectKindLabel, getRalColor } from "@/helpers/project-details";
import { getKindIcon } from "@/helpers/project-symbol";
import { useProjectProfile } from "@/hooks/store/use-project-profile";
import { useUserPermissions } from "@/hooks/store/user";
import { ProjectDetailsDialog } from "./details-dialog";

/** One line with what everyone needs to know about the project: customer, numbers, colour, approval. */
export const ProjectHead = observer(function ProjectHead() {
  const { workspaceSlug, projectId } = useParams();
  const slug = workspaceSlug?.toString() ?? "";
  const id = projectId?.toString() ?? "";
  const { getProfile, getCustomerOf, isLoaded } = useProjectProfile();
  const { allowPermissions } = useUserPermissions();
  const [isOpen, setIsOpen] = useState(false);
  const [isPlanOpen, setIsPlanOpen] = useState(false);
  if (!isLoaded || !id) return null;
  const profile = getProfile(id);
  const customer = getCustomerOf(id);
  const isEditable = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.PROJECT,
    slug,
    id
  );
  const color = getRalColor(profile.color_ral);
  const KindIcon = getKindIcon(profile.kind);
  const facts = [
    { field: "number_switchgear", label: localText("Switchgear"), value: profile.number_switchgear },
    { field: "number_systems", label: localText("Systems engineering"), value: profile.number_systems },
    { field: "kind", value: profile.kind && getProjectKindLabel(profile.kind) },
    { field: "corrosion", value: profile.corrosion, note: profile.corrosion_note },
    { field: "color_ral", value: profile.color_ral && `RAL ${profile.color_ral}`, note: profile.color_note },
  ].filter(({ value }) => value);
  const isEmpty = !customer && facts.length === 0 && !profile.approved_at;
  if (isEmpty && !isEditable) return null;

  const planButton = isEditable && (
    <button
      type="button"
      className="flex shrink-0 items-center gap-1.5 rounded-sm border border-subtle px-2 py-1 font-medium whitespace-nowrap hover:bg-layer-1"
      title={localText("Schedule for the customer")}
      onClick={() => setIsPlanOpen(true)}
    >
      <FileText size={13} className="text-tertiary" />
      {localText("PDF for the customer")}
    </button>
  );

  return (
    <>
      <div className="hidden shrink-0 items-center gap-4 border-b border-subtle bg-surface-1 px-5 py-1.5 text-12 md:flex">
        {isEmpty ? (
          <>
            <button
              type="button"
              className="flex-1 py-1 text-left text-tertiary hover:text-accent-primary"
              onClick={() => setIsOpen(true)}
            >
              {localText("+ Add customer, project numbers and colour")}
            </button>
            {planButton}
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-x-4 overflow-hidden">
              {customer && (
                <span className="flex min-w-32 items-center gap-2">
                  {customer.logo_url && <CustomerLogo customer={customer} className="h-7 w-14" />}
                  <span className="truncate font-medium">{customer.name}</span>
                </span>
              )}
              {facts.map(({ field, label, value, note }) => (
                <span
                  key={field}
                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap"
                  title={[getDetailLabel(field), value, note].filter(Boolean).join(" · ")}
                >
                  {label && <span className="hidden text-tertiary min-[1400px]:inline">{label}</span>}
                  {field === "kind" && KindIcon && <KindIcon className="size-4 text-tertiary" aria-hidden="true" />}
                  {field === "color_ral" && color && (
                    <span className="size-3 rounded-xs border border-strong" style={{ backgroundColor: color }} />
                  )}
                  {value}
                </span>
              ))}
            </div>
            <span
              className={cn("flex shrink-0 items-center gap-1.5 rounded-sm px-2 py-1 whitespace-nowrap", {
                "bg-success-subtle text-success-primary": !!profile.approved_at,
                "bg-layer-1 text-secondary": !profile.approved_at,
              })}
              title={[profile.approved_by_name, profile.approval_note].filter(Boolean).join(" · ") || undefined}
            >
              {profile.approved_at ? <CheckCircle2 size={13} /> : <Circle size={13} />}
              {profile.approved_at
                ? localText("Approved on {date}", { date: renderFormattedDate(profile.approved_at) ?? "" })
                : localText("Approval open")}
            </span>
            {planButton}
            <button
              type="button"
              className="flex size-7 shrink-0 items-center justify-center rounded-sm text-tertiary hover:bg-layer-1 hover:text-primary"
              title={isEditable ? localText("Edit project details") : localText("Project details")}
              aria-label={isEditable ? localText("Edit project details") : localText("Project details")}
              onClick={() => setIsOpen(true)}
            >
              <Pencil size={14} />
            </button>
          </>
        )}
      </div>
      {isPlanOpen && <CustomerPlanDialog workspaceSlug={slug} projectId={id} onClose={() => setIsPlanOpen(false)} />}
      {isOpen && (
        <ProjectDetailsDialog
          workspaceSlug={slug}
          projectId={id}
          isEditable={isEditable}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
});
