/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { act, render, screen } from "@testing-library/react";
import { observable, runInAction } from "mobx";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { EIssueLayoutTypes } from "@plane/types";
import type { IssuePaginationOptions, TIssuesResponse } from "@plane/types";
import { trackIssueWrite } from "@/helpers/issue-writes";
// first, as in the application, because the stores import each other
// oxlint-disable-next-line import/no-unassigned-import -- only the order counts
import "@/lib/store-context";
import type { IIssueRootStore } from "@/store/issue/root.store";
import { ProjectIssues } from "@/store/issue/project";
import type { IProjectIssuesFilter } from "@/store/issue/project";
import { IssueLayoutHOC } from "./issue-layout-HOC";

const current = vi.hoisted(() => ({ issues: undefined as unknown, fetchIssues: undefined as unknown }));
vi.mock("next/navigation", () => ({ useParams: () => ({ workspaceSlug: "ws" }) }));
vi.mock("@/hooks/use-issue-layout-store", () => ({ useIssueStoreType: () => "PROJECT" }));
vi.mock("@/hooks/store/use-issues", () => ({ useIssues: () => ({ issues: current.issues }) }));
vi.mock("@/hooks/use-issues-actions", () => ({ useIssuesActions: () => ({ fetchIssues: current.fetchIssues }) }));
vi.mock("./empty-states", () => ({ IssueLayoutEmptyState: () => <p>empty</p> }));

type TRow = { id: string; name: string; parent_id?: string };
const answer = (rows: TRow[], next = false) =>
  ({
    results: rows,
    total_count: rows.length,
    next_cursor: "100:1:0",
    prev_cursor: "100:-1:1",
    next_page_results: next,
  }) as unknown as TIssuesResponse;
const rows = (count: number, name = "old") => Array.from({ length: count }, (_, i) => ({ id: `${i}`, name }));

let map: Record<string, TRow>;
let store: ProjectIssues;
let requests: { params: Record<string, unknown>; signal?: AbortSignal; resolve: (value: TIssuesResponse) => void }[];
let mounts: number;
let layout: EIssueLayoutTypes;

function Chart() {
  useEffect(() => {
    mounts += 1;
  }, []);
  return <p>chart</p>;
}

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const changed = () => window.dispatchEvent(new CustomEvent("plane:issues-changed", { detail: { workspace: "ws" } }));
const load = async (count: number, options: IssuePaginationOptions = { canGroup: false, perPageCount: 100 }) => {
  const request = store.fetchIssues("ws", "p", "init-loader", options);
  requests.pop()!.resolve(answer(rows(count)));
  await request;
};

const setUp = async () => {
  vi.useFakeTimers();
  map = observable({});
  requests = [];
  mounts = 0;
  const root = {
    rootStore: { router: {}, projectRoot: { project: { fetchProjectDetails: () => undefined } } },
    issues: {
      getIssueById: (id: string) => map[id],
      getIssuesByIds: (ids: string[]) => ids.map((id) => map[id]),
      addIssue: (list: TRow[]) => runInAction(() => list.forEach((row) => (map[row.id] = row))),
    },
    issueDetail: { relation: { extractRelationsFromIssues: () => undefined } },
  };
  const filter = {
    issueFilters: { displayFilters: { layout, order_by: "sort_order" } },
    getFilterParams: (options: IssuePaginationOptions, _id: string, cursor?: string) => ({
      per_page: options.perPageCount,
      cursor,
    }),
  };
  store = new ProjectIssues(root as unknown as IIssueRootStore, filter as unknown as IProjectIssuesFilter);
  vi.spyOn(store.issueService, "getIssues").mockImplementation(
    (_workspace, _project, params, config) =>
      new Promise((resolve, reject) => {
        const signal = (config as { signal?: AbortSignal } | undefined)?.signal;
        signal?.addEventListener("abort", () => reject(new Error("canceled")));
        requests.push({ params: params as Record<string, unknown>, signal, resolve });
      })
  );
  current.issues = store;
  current.fetchIssues = (type: "mutation", options: IssuePaginationOptions) =>
    store.fetchIssues("ws", "p", type, options);
  await load(5);
};
beforeEach(() => {
  layout = EIssueLayoutTypes.GANTT;
  return setUp();
});
afterEach(() => {
  vi.useRealTimers();
});

const show = () =>
  render(
    <IssueLayoutHOC layout={EIssueLayoutTypes.GANTT}>
      <Chart />
    </IssueLayoutHOC>
  );

test("the chart stays while the list is loaded again after a change", async () => {
  show();
  changed();
  changed();
  await wait(300);
  expect(requests).toHaveLength(1);
  expect(store.getIssueIds()).toHaveLength(5);
  expect(store.getIssueLoader()).toBeUndefined();
  requests[0].resolve(answer(rows(6, "new")));
  await wait(0);
  expect(store.getIssueIds()).toHaveLength(6);
  expect(map["0"].name).toBe("new");
  expect(screen.getByText("chart")).toBeTruthy();
  expect(mounts).toBe(1);
});

test("an answer from before a further change is dropped and the list loaded again", async () => {
  show();
  changed();
  await wait(300);
  let finish: (() => void) | undefined;
  const write = trackIssueWrite(() => new Promise<void>((resolve) => (finish = resolve)));
  runInAction(() => (map["0"] = { id: "0", name: "typed" }));
  requests[0].resolve(answer(rows(5, "outdated")));
  await wait(5000);
  expect(map["0"].name).toBe("typed");
  expect(requests).toHaveLength(1);
  finish?.();
  await write;
  await wait(300);
  expect(requests).toHaveLength(2);
  requests[1].resolve(answer(rows(5, "new")));
  await wait(0);
  expect(map["0"].name).toBe("new");
});

test("changing the window loads at most once a minute", async () => {
  show();
  window.dispatchEvent(new Event("focus"));
  await wait(50_000);
  expect(requests).toHaveLength(0);
  await wait(11_000);
  window.dispatchEvent(new Event("focus"));
  window.dispatchEvent(new Event("focus"));
  await wait(0);
  expect(requests).toHaveLength(1);
  requests[0].resolve(answer(rows(5)));
  await wait(0);
  window.dispatchEvent(new Event("focus"));
  await wait(1000);
  expect(requests).toHaveLength(1);
  expect(mounts).toBe(1);
});

test("further pages stay loaded and the page size stays the same", async () => {
  await load(250, { canGroup: false, perPageCount: 100 });
  show();
  changed();
  await wait(300);
  expect(requests[0].params.per_page).toBe(300);
  requests[0].resolve(answer(rows(251)));
  await wait(0);
  expect(store.getIssueIds()).toHaveLength(251);
  expect(store.paginationOptions?.perPageCount).toBe(100);
});

test("a failed refresh leaves the list as it is", async () => {
  show();
  changed();
  await wait(300);
  store.cancelRefresh();
  await wait(0);
  expect(store.getIssueIds()).toHaveLength(5);
  expect(mounts).toBe(1);
  window.dispatchEvent(new Event("focus"));
  await wait(0);
  expect(requests).toHaveLength(2);
});

test("the list loads its second page although sub work items have no row", async () => {
  layout = EIssueLayoutTypes.LIST;
  await setUp();
  const request = store.fetchIssues("ws", "p", "init-loader", { canGroup: false, perPageCount: 100 });
  const tasks = rows(100).map((row, index) => (index < 90 ? Object.assign(row, { parent_id: "99" }) : row));
  requests.pop()!.resolve(answer(tasks, true));
  await request;
  expect(store.getIssueIds()).toHaveLength(10);
  expect(store.getLoadedIssueCount()).toBe(100);
  void store.fetchNextIssues("ws", "p");
  expect(requests[0].params.cursor).toBe("100:1:0");
});
