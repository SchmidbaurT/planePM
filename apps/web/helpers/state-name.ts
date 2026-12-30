/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { localText } from "@plane/i18n";

/** The names every new project starts with. Names somebody has chosen are never touched. */
const DEFAULT_STATE_NAMES = new Set(["Backlog", "Todo", "In Progress", "Blocked", "Done", "Cancelled"]);

/** The default states by their name in the chosen language, e.g. "Offen" for "Todo". The database keeps the original. */
export const localStateName = (name: string): string => (DEFAULT_STATE_NAMES.has(name) ? localText(name) : name);

/** Names the default states in the chosen language, unless that would give two states of a project the same name. */
export function withLocalStateNames<T extends { name: string; project_id: string }>(states: T[]): T[] {
  const taken = new Set(states.map((state) => `${state.project_id}|${state.name}`));
  return states.map((state) => {
    const name = localStateName(state.name);
    return name === state.name || taken.has(`${state.project_id}|${name}`) ? state : { ...state, name };
  });
}
