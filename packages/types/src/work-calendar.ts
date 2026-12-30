/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** A public holiday. Switched off ones are ordinary working days. */
export type THoliday = { key: string; name: string; is_active: boolean; dates: string[] };

/** A period of the workspace's own, such as a company vacation. */
export type TCalendarEntry = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  /** Planning skips these days. Otherwise the entry is only shown as a hint. */
  is_day_off: boolean;
};

export type TWorkCalendar = { holidays: THoliday[]; entries: TCalendarEntry[] };
