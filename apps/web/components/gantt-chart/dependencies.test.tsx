/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TTimelineRelation } from "@plane/types";
import { TimelineDependencies } from "./dependencies";
import { TimelineDependencyViewContext } from "./contexts";
import type { TDependencyMode } from "./contexts";
import { planningService } from "@/services/planning.service";

const chart = vi.hoisted(() => ({
  activeBlockId: null as string | null,
  bars: {} as Record<string, { marginLeft: number; width: number }>,
}));
const change = vi.hoisted(() => vi.fn());
const convert = vi.hoisted(() => vi.fn());

vi.mock("@plane/i18n", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  localText: (text: string, params: Record<string, string | number> = {}) =>
    text.replaceAll(/\{(\w+)\}/g, (_, key: string) => String(params[key])),
}));
vi.mock("@/hooks/store/user", () => ({
  useUser: () => ({ data: { id: "user" } }),
  useUserPermissions: () => ({ allowPermissions: () => true }),
}));
vi.mock("@/hooks/store/use-schedule", () => ({ useSchedule: () => ({ change }) }));
vi.mock("@/hooks/use-timeline-chart", () => ({
  useTimeLineChartStore: () => ({
    activeBlockId: chart.activeBlockId,
    currentViewData: { data: { dayWidth: 10 } },
    // One day is 10 wide, the chart begins on the 1st of October
    getPositionFromDateOnGantt: (date: string) => (Number(date.slice(8, 10)) - 1) * 10,
    getBlockById: (id: string) =>
      chart.bars[id] && { start_date: "2026-10-01", target_date: "2026-10-31", position: chart.bars[id] },
  }),
}));
vi.mock("@/services/planning.service", () => ({ planningService: { relations: vi.fn() } }));
vi.mock("@/services/issue", () => ({
  IssueService: class {
    convertBlockers = convert;
  },
}));

const relation: TTimelineRelation = {
  id: "edge",
  relation_type: "finish_to_start",
  source_id: "source",
  source_name: "Material",
  source_project_id: "project",
  target_id: "target",
  target_name: "Assembly",
  target_project_id: "project",
  source_date: "2026-10-10",
  target_date: "2026-10-05",
  date_conflict: true,
  is_assessable: true,
  is_blocking: false,
  buffer_days: 0,
  source_date_with_buffer: null,
  is_active: true,
};
const planned: TTimelineRelation = { ...relation, target_date: "2026-10-11", date_conflict: false };

beforeEach(() => {
  vi.clearAllMocks();
  chart.activeBlockId = null;
  chart.bars = { source: { marginLeft: 0, width: 100 }, target: { marginLeft: 40, width: 50 } };
  vi.mocked(planningService.relations).mockResolvedValue([relation]);
});

function renderLines(rowIds = ["source", "target"], mode: TDependencyMode = "all") {
  const { container } = render(
    <MemoryRouter>
      <SWRConfig value={{ provider: () => new Map() }}>
        {/* oxlint-disable-next-line react/jsx-no-constructed-context-values -- rendered once per test */}
        <TimelineDependencyViewContext.Provider value={{ mode }}>
          <TimelineDependencies
            workspace="workspace"
            projectIds={["project"]}
            rowIds={rowIds}
            getIssue={(id) => ({ parent_id: { source: "first", target: "second", other: "second" }[id] })}
          />
        </TimelineDependencyViewContext.Provider>
      </SWRConfig>
    </MemoryRouter>
  );
  return () => [...container.querySelectorAll("path[data-relation-id]")].map((path) => path.getAttribute("data-group"));
}

describe("lines in the timeline", () => {
  it("draws a conflict and explains it on click", async () => {
    const lines = renderLines();
    fireEvent.click(await screen.findByRole("button", { name: /Assembly.*starts 5 days before the end of.*Material/ }));
    expect(lines()).toEqual(["conflict"]);
    const panel = screen.getByRole("complementary", { name: "planning.dependencies" });
    expect(within(panel).getByRole("link", { name: "Material" })).toBeTruthy();
    expect(within(panel).getByRole("link", { name: "Assembly" })).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "close" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });
  it("shows a conflict already while the bar is being dragged", async () => {
    vi.mocked(planningService.relations).mockResolvedValue([planned]);
    const lines = renderLines();
    await screen.findByRole("button", { name: "Overview" });
    expect(lines()).toEqual(["conflict"]);
  });
  it("leaves out relations that say nothing about the order", async () => {
    vi.mocked(planningService.relations).mockResolvedValue([{ ...relation, relation_type: "relates_to" }]);
    const lines = renderLines();
    await waitFor(() => expect(planningService.relations).toHaveBeenCalled());
    expect(lines()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Overview" })).toBeNull();
  });
  it("draws one line for several dependencies below closed rows, the conflict decides", async () => {
    chart.bars = { first: { marginLeft: 0, width: 200 }, second: { marginLeft: 0, width: 300 } };
    vi.mocked(planningService.relations).mockResolvedValue([
      planned,
      { ...relation, id: "worse", target_id: "other", target_name: "Test" },
    ]);
    const lines = renderLines(["first", "second"]);
    await screen.findByRole("button", { name: "1 date conflict" });
    expect(lines()).toEqual(["conflict"]);
  });
  it("draws nothing within one closed row, but still counts it", async () => {
    chart.bars = { project: { marginLeft: 0, width: 200 } };
    const lines = renderLines(["project"]);
    await screen.findByRole("button", { name: "1 date conflict" });
    expect(lines()).toEqual([]);
  });
  it.each([
    ["none", null, []],
    ["hover", null, []],
    ["hover", "target", ["planned"]],
    ["conflicts", null, []],
    ["all", null, ["planned"]],
  ] as const)("mode %s with the mouse on %s", async (mode, active, expected) => {
    chart.activeBlockId = active;
    chart.bars.target = { marginLeft: 100, width: 50 };
    vi.mocked(planningService.relations).mockResolvedValue([planned]);
    const lines = renderLines(undefined, mode);
    await screen.findByRole("button", { name: "Overview" });
    expect(lines()).toEqual(expected);
  });
});

describe("overview of the dependencies", () => {
  it("lets the dates be adjusted, starting from the predecessor", async () => {
    renderLines();
    fireEvent.click(await screen.findByRole("button", { name: "1 date conflict" }));
    fireEvent.click(screen.getByRole("button", { name: "Adjust dates" }));
    await waitFor(() => expect(change).toHaveBeenCalledWith("workspace", "project", [{ id: "source" }]));
  });
  it("does not offer it across projects, nothing is moved there", async () => {
    vi.mocked(planningService.relations).mockResolvedValue([{ ...relation, source_project_id: "elsewhere" }]);
    renderLines();
    fireEvent.click(await screen.findByRole("button", { name: "1 date conflict" }));
    expect(screen.queryByRole("button", { name: "Adjust dates" })).toBeNull();
  });
  it("turns a blocker into an order", async () => {
    vi.mocked(planningService.relations).mockResolvedValue([
      { ...relation, relation_type: "blocked_by", is_blocking: true },
    ]);
    renderLines();
    fireEvent.click(await screen.findByRole("button", { name: "1 blocked" }));
    expect(screen.getByText("No date conflicts. The order is right.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Only an order" }));
    await waitFor(() => expect(convert).toHaveBeenCalledWith("workspace", "project", ["edge"]));
  });
});
