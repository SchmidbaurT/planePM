/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { draggable, dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { attachClosestEdge, extractClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { MoreHorizontalOutline } from "@makeplane/propel/icons";
import { DropIndicator } from "@plane/blocks/common";
import { localText, useTranslation } from "@plane/i18n";
import type { TPhase } from "@plane/types";
import { cn } from "@plane/utils";
import { PhaseBadge } from "./phase-badge";

type Props = {
  phase: TPhase;
  isFirst: boolean;
  isLast: boolean;
  isEditable: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  /** Puts the phase with this id before or after this one */
  onDrop: (phaseId: string, edge: "top" | "bottom") => void;
  onMove: (step: -1 | 1) => void;
};

export const PhaseItem = observer(function PhaseItem(props: Props) {
  const { phase, isFirst, isLast, isEditable, onEdit, onToggle, onDelete, onDrop, onMove } = props;
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [edge, setEdge] = useState<string | null>(null);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  }, [onDrop]);

  useEffect(() => {
    const element = ref.current;
    if (!element || !isEditable) return;
    return combine(
      draggable({
        element,
        getInitialData: () => ({ type: "PHASE", id: phase.id }),
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source }) => source.data.type === "PHASE" && source.data.id !== phase.id,
        getData: ({ input }) => attachClosestEdge({}, { input, element, allowedEdges: ["top", "bottom"] }),
        onDrag: ({ self }) => setEdge(extractClosestEdge(self.data)),
        onDragLeave: () => setEdge(null),
        onDrop: ({ self, source }) => {
          setEdge(null);
          drop.current(source.data.id as string, extractClosestEdge(self.data) === "top" ? "top" : "bottom");
        },
      })
    );
  }, [phase.id, isEditable]);

  return (
    <div>
      <DropIndicator isVisible={edge === "top"} />
      <div
        ref={ref}
        className={cn(
          "flex min-h-11 items-center gap-3 rounded-lg border border-subtle bg-layer-2 px-3.5 py-2",
          isEditable && "cursor-grab",
          isDragging && "opacity-50"
        )}
      >
        <PhaseBadge phase={phase} className={cn("h-5 min-w-8", !phase.is_active && "opacity-50")} />
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-body-xs-medium",
            phase.is_active ? "text-primary" : "text-tertiary"
          )}
        >
          {phase.name}
        </span>
        {!phase.is_active && (
          <span className="shrink-0 text-caption-md-regular text-tertiary">{localText("Switched off")}</span>
        )}
        {isEditable && (
          <Menu>
            <MenuTrigger
              render={
                <IconButton
                  variant="ghost"
                  size="sm"
                  aria-label={`${t("aria_labels.common.more_actions")}: ${phase.name}`}
                  icon={<Icon icon={MoreHorizontalOutline} />}
                />
              }
            />
            <MenuContent side="bottom" align="end">
              <MenuItem label={t("edit")} onClick={onEdit} />
              {!isFirst && <MenuItem label={localText("Move up")} onClick={() => onMove(-1)} />}
              {!isLast && <MenuItem label={localText("Move down")} onClick={() => onMove(1)} />}
              <MenuItem label={localText(phase.is_active ? "Switch off" : "Switch on")} onClick={onToggle} />
              <MenuItem label={t("delete")} onClick={onDelete} />
            </MenuContent>
          </Menu>
        )}
      </div>
      <DropIndicator isVisible={edge === "bottom"} />
    </div>
  );
});
