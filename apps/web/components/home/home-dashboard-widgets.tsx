/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams, usePathname } from "next/navigation";
// plane imports
import { EmptyStateCompact } from "@plane/blocks/empty-state";
import { localText, useTranslation } from "@plane/i18n";
import type { THomeWidgetKeys, THomeWidgetProps } from "@plane/types";
import { cn } from "@plane/utils";
// hooks
import { useHome } from "@/hooks/store/use-home";
import { useProject } from "@/hooks/store/use-project";
// local imports
import { StickiesWidget } from "../stickies/widget";
import { ExternalWorkWidget } from "./planning/external-work";
import { MyPhaseWidget } from "./planning/my-phase";
import { MyWorkWidget } from "./planning/my-work";
import { AttentionWidget, ProjectOverviewWidget, UpcomingDatesWidget } from "./planning/projects";
import { HomeLoader, NoProjectsEmptyState, RecentActivityWidget } from "./widgets";
import { DashboardQuickLinks } from "./widgets/links";
import { ManageWidgetsModal } from "./widgets/manage";

/** Our own widgets have their titles in German and English only, like the rest of the planning */
export const getWidgetTitle = (key: THomeWidgetKeys, t: (key: string, params?: Record<string, unknown>) => string) => {
  const own: Partial<Record<THomeWidgetKeys, string>> = {
    my_work: "My tasks",
    attention: "Needs attention",
    project_overview: "Projects at a glance",
    upcoming_dates: "Next dates",
    external_work: "External work",
    my_phase: "My phase",
  };
  const title = own[key];
  return title ? localText(title) : t(HOME_WIDGETS_LIST[key]?.title, { count: 1 });
};

export const HOME_WIDGETS_LIST: {
  [key in THomeWidgetKeys]: {
    component: React.FC<THomeWidgetProps> | null;
    fullWidth: boolean;
    title: string;
  };
} = {
  my_work: { component: MyWorkWidget, fullWidth: false, title: "" },
  attention: { component: AttentionWidget, fullWidth: false, title: "" },
  project_overview: { component: ProjectOverviewWidget, fullWidth: false, title: "" },
  upcoming_dates: { component: UpcomingDatesWidget, fullWidth: false, title: "" },
  external_work: { component: ExternalWorkWidget, fullWidth: false, title: "" },
  my_phase: { component: MyPhaseWidget, fullWidth: false, title: "" },
  quick_links: {
    component: DashboardQuickLinks,
    fullWidth: false,
    title: "home.quick_links.title_plural",
  },
  recents: {
    component: RecentActivityWidget,
    fullWidth: false,
    title: "home.recents.title",
  },
  my_stickies: {
    component: StickiesWidget,
    fullWidth: true,
    title: "stickies.title",
  },
  new_at_plane: {
    component: null,
    fullWidth: false,
    title: "home.new_at_plane.title",
  },
  quick_tutorial: {
    component: null,
    fullWidth: false,
    title: "home.quick_tutorial.title",
  },
};

export const DashboardWidgets = observer(function DashboardWidgets() {
  // router
  const { workspaceSlug } = useParams();
  // navigation
  const pathname = usePathname();
  // store hooks
  const { toggleWidgetSettings, widgetsMap, showWidgetSettings, orderedWidgets, isAnyWidgetEnabled, loading } =
    useHome();
  const { loader } = useProject();
  // plane hooks
  const { t } = useTranslation();
  // derived values
  const isWikiApp = pathname.includes(`/${workspaceSlug.toString()}/pages`);
  if (!workspaceSlug) return null;
  if (loading || loader !== "loaded") return <HomeLoader />;

  return (
    <div className="relative flex h-full w-full flex-col gap-7">
      <ManageWidgetsModal
        workspaceSlug={workspaceSlug.toString()}
        isModalOpen={showWidgetSettings}
        handleOnClose={() => toggleWidgetSettings(false)}
      />
      {!isWikiApp && <NoProjectsEmptyState />}

      {isAnyWidgetEnabled ? (
        <div className="grid grid-cols-1 items-start gap-x-8 gap-y-8 pt-3 pb-4 xl:grid-cols-2">
          {orderedWidgets.map((key) => {
            const WidgetComponent = HOME_WIDGETS_LIST[key]?.component;
            const isEnabled = widgetsMap[key]?.is_enabled;
            if (!WidgetComponent || !isEnabled) return null;
            return (
              // A widget that shows nothing leaves no gap
              <div
                key={key}
                className={cn("min-w-0 empty:hidden", { "xl:col-span-2": HOME_WIDGETS_LIST[key].fullWidth })}
              >
                <WidgetComponent workspaceSlug={workspaceSlug.toString()} />
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid h-full w-full place-items-center">
          <EmptyStateCompact
            title={t("home.empty.widgets.title")}
            description={t("home.empty.widgets.description")}
            assetKey="widget"
          />
        </div>
      )}
    </div>
  );
});
