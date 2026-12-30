/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { Collapsible } from "@makeplane/propel/components/collapsible";
import { ListItem, ListItemLabel } from "@makeplane/propel/components/list";
import { ListItemLink } from "@makeplane/propel/elements/list";
import { useTranslation } from "@plane/i18n";
import { PhaseBadge } from "@/components/phases/phase-badge";
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { usePhase } from "@/hooks/store/use-phase";
import useLocalStorage from "@/hooks/use-local-storage";

/** A page for each phase with its work items from all projects. New and renamed phases show up by themselves. */
export const SidebarPhases = observer(function SidebarPhases() {
  const { t } = useTranslation();
  const { workspaceSlug } = useParams();
  const pathname = usePathname();
  const { activePhases } = usePhase();
  const { toggleSidebar } = useAppTheme();
  const { storedValue: isOpen, setValue: setIsOpen } = useLocalStorage<boolean>("is_phases_menu_open", false);
  if (activePhases.length === 0) return null;
  return (
    <Collapsible
      placement="sidebar"
      open={!!isOpen}
      onOpenChange={setIsOpen}
      trigger={<span className="text-body-xs-semibold whitespace-nowrap text-tertiary">{t("planning.phases")}</span>}
    >
      <div className="flex w-full flex-col gap-px">
        {activePhases.map((phase) => {
          const href = `/${workspaceSlug}/phases/${phase.id}/`;
          return (
            <ListItem key={phase.id} density="comfortable">
              <ListItemLink
                href={href}
                render={<Link href={href} />}
                onClick={() => {
                  if (window.innerWidth < 768) toggleSidebar();
                }}
                aria-current={pathname.includes(`/phases/${phase.id}`) ? "page" : undefined}
              >
                <PhaseBadge phase={phase} />
                <ListItemLabel>{phase.name}</ListItemLabel>
              </ListItemLink>
            </ListItem>
          );
        })}
      </div>
    </Collapsible>
  );
});
