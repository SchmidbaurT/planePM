/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { Link } from "react-router";
import { Building2 } from "lucide-react";
import { Button } from "@makeplane/propel/components/button";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { Header } from "@plane/blocks/layout";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { localText, useTranslation } from "@plane/i18n";
import type { TCustomer } from "@plane/types";
import { cn } from "@plane/utils";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { PageHead } from "@/components/core/page-title";
import { planningInputClass } from "@/components/project/view-controls";
import { useProject } from "@/hooks/store/use-project";
import { useProjectProfile } from "@/hooks/store/use-project-profile";
import { useUserPermissions } from "@/hooks/store/user";
import { CustomerDialog } from "./customer-dialog";
import { CustomerLogo } from "./customer-logo";

/** All customers of the workspace with their projects. */
export const CustomersRoot = observer(function CustomersRoot({ workspaceSlug }: { workspaceSlug: string }) {
  const { t } = useTranslation();
  const { customers, isLoaded, profileMap, deleteCustomer } = useProjectProfile();
  const { getProjectById } = useProject();
  const { allowPermissions } = useUserPermissions();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<TCustomer | "new">();
  const [toDelete, setToDelete] = useState<TCustomer>();
  const [isDeleting, setIsDeleting] = useState(false);
  const isEditable = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.WORKSPACE,
    workspaceSlug
  );

  const query = search.trim().toLocaleLowerCase();
  const shown = customers.filter(({ name, number, contact_name }) =>
    [name, number, contact_name].some((value) => value?.toLocaleLowerCase().includes(query))
  );
  const getProjects = (customer: TCustomer) =>
    Object.values(profileMap).flatMap(({ project_id, customer_id }) => {
      const project = customer_id === customer.id ? getProjectById(project_id) : undefined;
      return project && !project.archived_at ? [project] : [];
    });

  const remove = async () => {
    if (!toDelete) return;
    setIsDeleting(true);
    try {
      await deleteCustomer(workspaceSlug, toDelete.id);
      setToDelete(undefined);
    } catch (failure) {
      const status = (failure as { response?: { status?: number } })?.response?.status;
      setToast({
        type: "error",
        title: t("error"),
        message:
          status === 409
            ? localText("This customer has projects. Set it to inactive instead.")
            : localText("The change could not be saved. Please reload the page and try again."),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <PageHead title={t("planning.customers")} />
      <AppHeader
        header={
          <Header>
            <Header.LeftItem>
              <Breadcrumbs>
                <Breadcrumbs.Item
                  component={<BreadcrumbLink label={t("planning.customers")} icon={<Building2 size={16} />} isLast />}
                  isLast
                />
              </Breadcrumbs>
            </Header.LeftItem>
            {isEditable && (
              <Header.RightItem>
                <Button
                  variant="primary"
                  size="md"
                  stretch="auto"
                  label={localText("New customer")}
                  onClick={() => setEditing("new")}
                />
              </Header.RightItem>
            )}
          </Header>
        }
      />
      <ContentWrapper>
        <div className="flex h-full flex-col">
          <div className="border-b border-subtle px-5 py-3">
            <input
              type="search"
              className={cn(planningInputClass, "w-full max-w-72")}
              aria-label={localText("Search customers")}
              placeholder={localText("Search customers")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {!isLoaded ? (
            <p role="status" className="p-5 text-13 text-secondary">
              {t("loading")}
            </p>
          ) : shown.length === 0 ? (
            <p className="p-5 text-13 text-secondary">
              {customers.length === 0
                ? localText("No customers yet. A project shows the logo of its customer everywhere.")
                : localText("No customer matches the search.")}
            </p>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-subtle overflow-y-auto">
              {shown.map((customer) => {
                const projects = getProjects(customer);
                return (
                  <li
                    key={customer.id}
                    className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-13 md:flex-nowrap", {
                      "opacity-60": !customer.is_active,
                    })}
                  >
                    <CustomerLogo customer={customer} />
                    <div className="min-w-0 flex-1 md:w-64 md:flex-none">
                      <p className="truncate font-medium">{customer.name}</p>
                      <p className="truncate text-12 text-tertiary">
                        {[customer.number, !customer.is_active && localText("Inactive")].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="min-w-0 text-12 text-secondary md:w-56">
                      <p className="truncate">{customer.contact_name}</p>
                      <p className="flex flex-wrap gap-x-3">
                        {customer.contact_email && (
                          <a className="truncate hover:text-accent-primary" href={`mailto:${customer.contact_email}`}>
                            {customer.contact_email}
                          </a>
                        )}
                        {customer.contact_phone && (
                          <a className="hover:text-accent-primary" href={`tel:${customer.contact_phone}`}>
                            {customer.contact_phone}
                          </a>
                        )}
                      </p>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                      {projects.map((project) => (
                        <Link
                          key={project.id}
                          className="truncate rounded-sm bg-layer-1 px-1.5 py-0.5 text-12 hover:text-accent-primary"
                          to={`/${workspaceSlug}/projects/${project.id}/issues/`}
                        >
                          {project.name}
                        </Link>
                      ))}
                    </div>
                    {isEditable && (
                      <div className="flex shrink-0 gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          stretch="auto"
                          label={t("edit")}
                          onClick={() => setEditing(customer)}
                        />
                        {!customer.project_count && projects.length === 0 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            stretch="auto"
                            label={t("delete")}
                            onClick={() => setToDelete(customer)}
                          />
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </ContentWrapper>
      {editing && (
        <CustomerDialog
          workspaceSlug={workspaceSlug}
          customer={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      <ConfirmDialog
        isOpen={!!toDelete}
        isSubmitting={isDeleting}
        handleClose={() => setToDelete(undefined)}
        handleSubmit={remove}
        title={localText("Delete customer")}
        content={localText("Delete “{name}” for good? This cannot be undone.", { name: toDelete?.name ?? "" })}
      />
    </>
  );
});
