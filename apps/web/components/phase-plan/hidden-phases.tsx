/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ChevronDown } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { localText } from "@plane/i18n";
import type { TPhase } from "@plane/types";

type Props = { phases: TPhase[]; isEditable: boolean; onShow: (id: string) => void };

/** Below the plan: which phases this project does without, and the way to get them back. */
export function HiddenPhases({ phases, isEditable, onShow }: Props) {
  const label =
    phases.length === 1
      ? localText("1 phase not needed")
      : localText("{count} phases not needed", { count: phases.length });
  return (
    <div className="flex h-10 shrink-0 items-center border-t border-subtle px-5 text-12 text-secondary">
      {isEditable ? (
        <Menu>
          <MenuTrigger
            render={
              <button type="button" className="flex items-center gap-1 rounded-sm px-1.5 py-1 hover:bg-layer-1">
                {label}
                <ChevronDown size={12} />
              </button>
            }
          />
          <MenuContent align="start" side="top">
            {phases.map((phase) => (
              <MenuItem
                key={phase.id}
                label={localText("Show “{name}”", { name: phase.name })}
                onClick={() => onShow(phase.id)}
              />
            ))}
          </MenuContent>
        </Menu>
      ) : (
        <span title={phases.map(({ name }) => name).join(", ")}>{label}</span>
      )}
    </div>
  );
}
