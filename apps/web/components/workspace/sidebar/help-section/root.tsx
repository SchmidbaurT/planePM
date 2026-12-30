/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React, { useState } from "react";
import { observer } from "mobx-react";
import { HelpOutline } from "@makeplane/propel/icons";
import { localText, useTranslation } from "@plane/i18n";
// ui
import { Menu, MenuContent, MenuFooter, MenuItem, MenuSeparator, MenuTrigger } from "@makeplane/propel/components/menu";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { IconButton } from "@makeplane/propel/elements/icon-button";
// hooks
import { useInstanceVersionLabel } from "@/hooks/use-instance-version";
import { usePowerK } from "@/hooks/store/use-power-k";
// local imports
import { QuickGuide } from "./quick-guide";

/** Our version of Plane. The AGPL asks for a link to the source code people are using. */
const SOURCE_CODE_URL = "https://github.com/SchmidbaurT/planePM";

export const HelpMenuRoot = observer(function HelpMenuRoot() {
  // store hooks
  const { t } = useTranslation();
  const { toggleShortcutsListModal } = usePowerK();
  const versionLabel = useInstanceVersionLabel();
  // states
  const [isQuickGuideOpen, setIsQuickGuideOpen] = useState(false);

  return (
    <>
      <QuickGuide isOpen={isQuickGuideOpen} onClose={() => setIsQuickGuideOpen(false)} />

      <Menu>
        <Tooltip label={t("power_k.group_titles.help")} side="bottom">
          <MenuTrigger
            render={
              <IconButton
                variant="ghost"
                size="md"
                aria-label={t("power_k.group_titles.help")}
                render={<button type="button" className="data-popup-open:bg-layer-transparent-active" />}
              >
                <HelpOutline className="size-4.5" />
              </IconButton>
            }
          />
        </Tooltip>
        <MenuContent
          side="bottom"
          align="end"
          footer={versionLabel ? <MenuFooter>{versionLabel}</MenuFooter> : undefined}
        >
          <MenuItem label={localText("Quick guide")} onClick={() => setIsQuickGuideOpen(true)} />
          <MenuItem label={t("keyboard_shortcuts")} onClick={() => toggleShortcutsListModal(true)} />
          <MenuSeparator />
          <MenuItem
            label={localText("Plane documentation")}
            onClick={() => window.open("https://go.plane.so/p-docs", "_blank", "noopener,noreferrer")}
          />
          <MenuItem
            label={localText("Source code of this version")}
            onClick={() => window.open(SOURCE_CODE_URL, "_blank", "noopener,noreferrer")}
          />
        </MenuContent>
      </Menu>
    </>
  );
});
