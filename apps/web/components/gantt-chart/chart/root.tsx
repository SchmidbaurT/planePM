/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
// plane imports
// components
import type { ChartDataType, IBlockUpdateData, IBlockUpdateDependencyData, TGanttViews } from "@plane/types";
import { cn } from "@plane/utils";
import { GanttChartHeader, GanttChartMainContent } from "@/components/gantt-chart";
// helpers
import type { TTimelinePosition } from "@/helpers/timeline-position";
import {
  getCenter,
  getScrollLeft,
  loadTimelinePosition,
  saveTimelinePosition,
  toLocalDate,
} from "@/helpers/timeline-position";
// hooks
import { useUserProfile } from "@/hooks/store/user";
import { useTimeLineChartStore } from "@/hooks/use-timeline-chart";
import { TimelineDependencyViewContext } from "../contexts";
//
import { SIDEBAR_WIDTH } from "../constants";
import { currentViewDataWithView } from "../data";
import type { IMonthBlock, IMonthView, IWeekBlock } from "../views";
import { getNumberOfDaysBetweenTwoDates, monthView, quarterView, weekView } from "../views";

type ChartViewRootProps = {
  border: boolean;
  title: string;
  loaderTitle: string;
  blockIds: string[];
  blockUpdateHandler: (block: any, payload: IBlockUpdateData) => void;
  blockToRender: (data: any) => React.ReactNode;
  sidebarToRender: (props: any) => React.ReactNode;
  enableBlockLeftResize: boolean | ((blockId: string) => boolean);
  enableBlockRightResize: boolean | ((blockId: string) => boolean);
  enableBlockMove: boolean | ((blockId: string) => boolean);
  enableReorder: boolean | ((blockId: string) => boolean);
  enableAddBlock: boolean | ((blockId: string) => boolean);
  enableSelection: boolean | ((blockId: string) => boolean);
  enableDependency: boolean | ((blockId: string) => boolean);
  bottomSpacing: boolean;
  showAllBlocks: boolean;
  loadMoreBlocks?: () => void;
  updateBlockDates?: (updates: IBlockUpdateDependencyData[]) => Promise<void>;
  canLoadMoreBlocks?: boolean;
  quickAdd?: React.ReactNode | undefined;
  showToday: boolean;
  isEpic?: boolean;
  initialView?: TGanttViews;
  extraRows?: { id: string; sidebar: React.ReactNode; chart: React.ReactNode }[];
  itemCount?: number;
  dependencyOverlay?: React.ReactNode;
};

const timelineViewHelpers = {
  week: weekView,
  month: monthView,
  quarter: quarterView,
};

const getSidebarWidth = () => document.getElementById("gantt-sidebar")?.getBoundingClientRect().width ?? SIDEBAR_WIDTH;

const getPosition = (chartData: ChartDataType | undefined) => {
  const scrollContainer = document.querySelector("#gantt-container");
  if (!scrollContainer || !chartData) return undefined;
  const { scrollLeft, scrollTop, clientWidth } = scrollContainer;
  const { startDate, dayWidth } = chartData.data;
  return {
    ...getCenter(startDate, { scrollLeft, clientWidth, sidebarWidth: getSidebarWidth(), dayWidth }),
    scrollTop,
  };
};

const handleScrollToPosition = (currentState: ChartDataType, position: Omit<TTimelinePosition, "view">) => {
  const scrollContainer = document.querySelector("#gantt-container");
  if (!scrollContainer) return;
  const { startDate, dayWidth } = currentState.data;
  const { clientWidth } = scrollContainer;
  scrollContainer.scrollLeft = getScrollLeft(startDate, position, {
    clientWidth,
    sidebarWidth: getSidebarWidth(),
    dayWidth,
  });
  scrollContainer.scrollTop = position.scrollTop;
};

export const ChartViewRoot = observer(function ChartViewRoot(props: ChartViewRootProps) {
  const {
    border,
    title,
    blockIds,
    loadMoreBlocks,
    loaderTitle,
    blockUpdateHandler,
    sidebarToRender,
    blockToRender,
    canLoadMoreBlocks,
    enableBlockLeftResize,
    enableBlockRightResize,
    enableBlockMove,
    enableReorder,
    enableAddBlock,
    enableSelection,
    enableDependency,
    bottomSpacing,
    showAllBlocks,
    quickAdd,
    showToday,
    updateBlockDates,
    isEpic = false,
    initialView,
    extraRows,
    itemCount,
    dependencyOverlay,
  } = props;
  // states
  const [itemsContainerWidth, setItemsContainerWidth] = useState(0);
  const [fullScreenMode, setFullScreenMode] = useState(false);
  const [showDependencies, setShowDependencies] = useState(true);
  const [dependencyMode, setDependencyMode] = useState<"all" | "focus" | "conflicts">("all");
  const [focusId, setFocusId] = useState("");
  const dependencyView = useMemo(() => ({ mode: dependencyMode, focusId, setFocusId }), [dependencyMode, focusId]);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollLeftBeforeFullScreenToggle = useRef<number | null>(null);
  // the page address identifies the timeline, each project keeps its own position
  const positionKey = usePathname();
  const isPositioned = useRef(false);
  // hooks
  const chart = useTimeLineChartStore();
  const {
    currentView,
    currentViewData,
    renderView,
    updateCurrentView,
    updateCurrentViewData,
    updateRenderView,
    updateAllBlocksOnChartChangeWhileDragging,
    getBlockById,
  } = chart;
  const { data } = useUserProfile();
  const startOfWeek = data?.start_of_the_week;

  const updateCurrentViewRenderPayload = (
    side: null | "left" | "right",
    view: TGanttViews,
    targetDate?: Date,
    position?: Omit<TTimelinePosition, "view">
  ) => {
    const selectedCurrentView: TGanttViews = view;
    let selectedCurrentViewData: ChartDataType | undefined =
      selectedCurrentView && selectedCurrentView === currentViewData?.key
        ? currentViewData
        : currentViewDataWithView(view);

    if (selectedCurrentViewData === undefined) return;

    // a new chart is built around the wanted day, otherwise around today
    if (side === null)
      selectedCurrentViewData = {
        ...selectedCurrentViewData,
        data: {
          ...selectedCurrentViewData.data,
          currentDate: position ? toLocalDate(position.date) : new Date(),
        },
      };

    const currentViewHelpers = timelineViewHelpers[selectedCurrentView];
    const currentRender = currentViewHelpers.generateChart(selectedCurrentViewData, side, targetDate, startOfWeek);
    const mergeRenderPayloads = currentViewHelpers.mergeRenderPayloads as (
      a: IWeekBlock[] | IMonthView | IMonthBlock[],
      b: IWeekBlock[] | IMonthView | IMonthBlock[]
    ) => IWeekBlock[] | IMonthView | IMonthBlock[];

    // updating the prevData, currentData and nextData
    if (currentRender.payload) {
      updateCurrentViewData(currentRender.state);

      if (side === "left") {
        updateCurrentView(selectedCurrentView);
        updateRenderView(mergeRenderPayloads(currentRender.payload, renderView));
        updateItemsContainerWidth(currentRender.scrollWidth);
        if (!targetDate) updateCurrentLeftScrollPosition(currentRender.scrollWidth);
        updateAllBlocksOnChartChangeWhileDragging(currentRender.scrollWidth);
        setItemsContainerWidth(itemsContainerWidth + currentRender.scrollWidth);
      } else if (side === "right") {
        updateCurrentView(view);
        updateRenderView(mergeRenderPayloads(renderView, currentRender.payload));
        setItemsContainerWidth(itemsContainerWidth + currentRender.scrollWidth);
      } else {
        updateCurrentView(view);
        updateRenderView(currentRender.payload);
        setItemsContainerWidth(currentRender.scrollWidth);
        if (scrollTimer.current !== null) clearTimeout(scrollTimer.current);
        isPositioned.current = false;
        scrollTimer.current = setTimeout(() => {
          if (position) handleScrollToPosition(currentRender.state, position);
          else handleScrollToCurrentSelectedDate(currentRender.state, currentRender.state.data.currentDate);
          isPositioned.current = true;
          scrollTimer.current = null;
        }, 50);
      }
    }

    return currentRender.state;
  };

  const handleToday = () => updateCurrentViewRenderPayload(null, currentView);

  // the day in the middle stays where it is, only the scale changes
  const handleChartView = (view: TGanttViews) => {
    updateCurrentViewRenderPayload(
      null,
      view,
      undefined,
      isPositioned.current ? getPosition(currentViewData) : undefined
    );
  };

  const toggleFullScreenMode = () => {
    const scrollContainer = document.querySelector("#gantt-container") as HTMLDivElement | null;
    scrollLeftBeforeFullScreenToggle.current = scrollContainer?.scrollLeft ?? null;

    setFullScreenMode((prevData) => !prevData);
  };

  // handling the scroll positioning from left and right
  useEffect(() => {
    const position = loadTimelinePosition(positionKey);
    updateCurrentViewRenderPayload(null, initialView ?? position?.view ?? currentView, undefined, position);
    return () => {
      if (scrollTimer.current !== null) clearTimeout(scrollTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialView, positionKey]);

  useEffect(() => {
    const scrollContainer = document.querySelector("#gantt-container");
    if (!scrollContainer) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const handleScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // read from the store, the chart may have grown since this effect ran
        const position = isPositioned.current ? getPosition(chart.currentViewData) : undefined;
        if (position) saveTimelinePosition(positionKey, { ...position, view: chart.currentView });
      }, 150);
    };
    scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      scrollContainer.removeEventListener("scroll", handleScroll);
    };
  }, [fullScreenMode, chart, positionKey]);

  useLayoutEffect(() => {
    const scrollLeft = scrollLeftBeforeFullScreenToggle.current;
    if (scrollLeft === null) return;

    const scrollContainer = document.querySelector("#gantt-container") as HTMLDivElement | null;
    if (!scrollContainer) return;

    scrollContainer.scrollLeft = scrollLeft;
    scrollLeftBeforeFullScreenToggle.current = null;
  }, [fullScreenMode]);

  const updateItemsContainerWidth = (width: number) => {
    const scrollContainer = document.querySelector("#gantt-container") as HTMLDivElement;
    if (!scrollContainer) return;
    setItemsContainerWidth(width + scrollContainer?.scrollLeft);
  };

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- unchanged from Plane
  const updateCurrentLeftScrollPosition = (width: number) => {
    const scrollContainer = document.querySelector("#gantt-container") as HTMLDivElement;
    if (!scrollContainer) return;

    scrollContainer.scrollLeft = width + scrollContainer?.scrollLeft;
  };

  const handleScrollToCurrentSelectedDate = (currentState: ChartDataType, date: Date) => {
    const scrollContainer = document.querySelector("#gantt-container") as HTMLDivElement;
    if (!scrollContainer) return;

    const clientVisibleWidth: number = scrollContainer?.clientWidth;
    const sidebarWidth = getSidebarWidth();
    let scrollWidth: number = 0;
    let daysDifference: number = 0;
    daysDifference = getNumberOfDaysBetweenTwoDates(currentState.data.startDate, date);

    scrollWidth =
      Math.abs(daysDifference) * currentState.data.dayWidth -
      (clientVisibleWidth / 2 - currentState.data.dayWidth) +
      sidebarWidth / 2;

    scrollContainer.scrollLeft = scrollWidth;
  };

  const portalContainer = document.getElementById("full-screen-portal") as HTMLElement;

  const content = (
    <TimelineDependencyViewContext.Provider value={dependencyView}>
      <div
        className={cn("shadow relative flex h-full flex-col rounded-xs bg-surface-1 select-none", {
          "inset-0 z-[25] bg-surface-1": fullScreenMode,
          "border-[0.5px] border-subtle": border,
        })}
      >
        <GanttChartHeader
          blockIds={blockIds}
          fullScreenMode={fullScreenMode}
          toggleFullScreenMode={toggleFullScreenMode}
          handleChartView={handleChartView}
          handleToday={handleToday}
          loaderTitle={loaderTitle}
          showToday={showToday}
          itemCount={itemCount}
          dependencyControl={
            dependencyOverlay
              ? {
                  enabled: showDependencies,
                  toggle: () => setShowDependencies((value) => !value),
                  mode: dependencyMode,
                  setMode: setDependencyMode,
                  focusId,
                  setFocusId,
                  options: blockIds
                    .map((id) => ({ id, name: getBlockById(id)?.data?.name }))
                    .filter((item): item is { id: string; name: string } => !!item.name),
                }
              : undefined
          }
        />
        <GanttChartMainContent
          blockIds={blockIds}
          loadMoreBlocks={loadMoreBlocks}
          canLoadMoreBlocks={canLoadMoreBlocks}
          blockToRender={blockToRender}
          blockUpdateHandler={blockUpdateHandler}
          bottomSpacing={bottomSpacing}
          enableBlockLeftResize={enableBlockLeftResize}
          enableBlockMove={enableBlockMove}
          enableBlockRightResize={enableBlockRightResize}
          enableReorder={enableReorder}
          enableSelection={enableSelection}
          enableAddBlock={enableAddBlock}
          enableDependency={enableDependency}
          itemsContainerWidth={itemsContainerWidth}
          showAllBlocks={showAllBlocks}
          sidebarToRender={sidebarToRender}
          title={title}
          updateCurrentViewRenderPayload={updateCurrentViewRenderPayload}
          quickAdd={quickAdd}
          updateBlockDates={updateBlockDates}
          isEpic={isEpic}
          extraRows={extraRows}
          dependencyOverlay={showDependencies ? dependencyOverlay : undefined}
        />
      </div>
    </TimelineDependencyViewContext.Provider>
  );

  return fullScreenMode && portalContainer ? createPortal(content, portalContainer) : content;
});
