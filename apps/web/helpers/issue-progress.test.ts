/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it, vi } from "vitest";
import { clampProgress, getProgressUpdate, getShownProgress, isProgressAffected } from "./issue-progress";
import { trackIssueWrite } from "./issue-writes";
import { createProgressRefresh } from "./progress-refresh";

const state = (group: "backlog" | "unstarted" | "started" | "completed", id: string = group, is_blocked = false) => ({
  id,
  group,
  is_blocked,
});
const states = [state("backlog"), state("unstarted"), state("started", "blocked", true), state("started")];

describe("progress of a work item", () => {
  it("shows 100 as soon as the state is done, whatever was entered", () => {
    expect(getShownProgress({ state_id: "x", progress: 40 }, state("completed"))).toBe(100);
    expect(getShownProgress({ state_id: "x", progress: 40 }, state("started"))).toBe(40);
    expect(getShownProgress({ state_id: "x" }, undefined)).toBe(0);
  });

  it("keeps to steps of five between 0 and 100", () => {
    expect([-3, 42, 43, 99, 130].map(clampProgress)).toEqual([0, 40, 45, 100, 100]);
  });

  it("starts the work with the first progress, but not in a blocked state", () => {
    expect(getProgressUpdate(5, state("unstarted"), states)).toEqual({ progress: 5, state_id: "started" });
    expect(getProgressUpdate(0, state("unstarted"), states)).toEqual({ progress: 0 });
    expect(getProgressUpdate(100, state("started"), states)).toEqual({ progress: 100 });
    expect(getProgressUpdate(30, state("started", "blocked", true), states)).toEqual({ progress: 30 });
  });

  it("knows which changes can move the progress of a parent", () => {
    expect(isProgressAffected({ target_date: null })).toBe(true);
    expect(isProgressAffected({ name: "x" })).toBe(false);
  });
});

describe("refresh after a change", () => {
  it("waits for running changes and asks once for everything", async () => {
    const load = vi.fn(async () => {});
    const refresh = createProgressRefresh(load);
    let finish: () => void;
    const write = trackIssueWrite(() => new Promise<void>((resolve) => (finish = resolve)));
    refresh("ws", "p", ["a", "b"]);
    refresh("ws", "p", ["b", "c"]);
    expect(load).not.toHaveBeenCalled();
    finish!();
    await write;
    await vi.waitFor(() =>
      expect(load).toHaveBeenCalledExactlyOnceWith({ workspaceSlug: "ws", projectId: "p" }, ["a", "b", "c"])
    );
  });

  it("goes on after a failed request", async () => {
    const load = vi.fn(async () => {}).mockRejectedValueOnce(new Error("offline"));
    const refresh = createProgressRefresh(load);
    refresh("ws", "p", ["a"]);
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    refresh("ws", "p", ["b"]);
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });
});
