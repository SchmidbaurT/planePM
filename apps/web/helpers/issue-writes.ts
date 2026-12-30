/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

type TIssueWriteListener = (phase: "start" | "end") => void;

const listeners = new Set<TIssueWriteListener>();
let pending = 0;

export const hasPendingIssueWrites = () => pending > 0;

export const onIssueWrite = (listener: TIssueWriteListener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Runs a request that changes work items. Lists wait with their background refresh until it is done,
 * otherwise an answer from before the change would undo it on the screen for a moment.
 */
export const trackIssueWrite = async <T>(request: () => Promise<T>): Promise<T> => {
  pending += 1;
  listeners.forEach((listener) => listener("start"));
  try {
    return await request();
  } finally {
    pending -= 1;
    listeners.forEach((listener) => listener("end"));
  }
};
