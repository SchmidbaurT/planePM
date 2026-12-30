/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { TCalendarEntry, TWorkCalendar } from "@plane/types";
import { APIService } from "@/services/api.service";

class WorkCalendarService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private root(workspaceSlug: string) {
    return `/api/workspaces/${workspaceSlug}/calendar/`;
  }

  async load(workspaceSlug: string): Promise<TWorkCalendar> {
    return (await this.get(this.root(workspaceSlug))).data;
  }
  async switchHoliday(workspaceSlug: string, key: string, is_active: boolean): Promise<void> {
    await this.patch(`${this.root(workspaceSlug)}holidays/${key}/`, { is_active });
  }
  async create(workspaceSlug: string, data: Omit<TCalendarEntry, "id">): Promise<TCalendarEntry> {
    return (await this.post(`${this.root(workspaceSlug)}entries/`, data)).data;
  }
  async update(workspaceSlug: string, id: string, data: Partial<TCalendarEntry>): Promise<TCalendarEntry> {
    return (await this.patch(`${this.root(workspaceSlug)}entries/${id}/`, data)).data;
  }
  async remove(workspaceSlug: string, id: string): Promise<void> {
    await this.delete(`${this.root(workspaceSlug)}entries/${id}/`);
  }
}

export const workCalendarService = new WorkCalendarService();
