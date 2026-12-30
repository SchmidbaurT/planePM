/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { TPhase } from "@plane/types";
import { APIService } from "@/services/api.service";

class PhaseService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private root(workspaceSlug: string) {
    return `/api/workspaces/${workspaceSlug}/phases/`;
  }

  async list(workspaceSlug: string): Promise<TPhase[]> {
    return (await this.get(this.root(workspaceSlug))).data;
  }
  async create(workspaceSlug: string, data: Partial<TPhase>): Promise<TPhase> {
    return (await this.post(this.root(workspaceSlug), data)).data;
  }
  async createDefaults(workspaceSlug: string): Promise<TPhase[]> {
    return (await this.post(`${this.root(workspaceSlug)}defaults/`)).data;
  }
  async update(workspaceSlug: string, phaseId: string, data: Partial<TPhase>): Promise<TPhase> {
    return (await this.patch(`${this.root(workspaceSlug)}${phaseId}/`, data)).data;
  }
  async remove(workspaceSlug: string, phaseId: string): Promise<void> {
    await this.delete(`${this.root(workspaceSlug)}${phaseId}/`);
  }
  async order(workspaceSlug: string, phaseIds: string[]): Promise<TPhase[]> {
    return (await this.post(`${this.root(workspaceSlug)}order/`, { phase_ids: phaseIds })).data;
  }
}

export const phaseService = new PhaseService();
