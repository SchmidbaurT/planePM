/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { TCustomerPlan, TCustomerPlanOptions, TCustomerPlanOverview } from "@plane/types";
import { APIService } from "@/services/api.service";

class CustomerPlanService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private root(workspaceSlug: string, projectId: string) {
    return `/api/workspaces/${workspaceSlug}/projects/${projectId}/customer-plans/`;
  }

  async overview(workspaceSlug: string, projectId: string): Promise<TCustomerPlanOverview> {
    return (await this.get(this.root(workspaceSlug, projectId))).data;
  }
  async preview(
    workspaceSlug: string,
    projectId: string,
    options: TCustomerPlanOptions,
    reason: string
  ): Promise<Blob> {
    const url = `${this.root(workspaceSlug, projectId)}preview/`;
    return (await this.post(url, { options, reason }, { responseType: "blob" })).data;
  }
  async release(
    workspaceSlug: string,
    projectId: string,
    options: TCustomerPlanOptions,
    reason: string
  ): Promise<TCustomerPlan> {
    return (await this.post(this.root(workspaceSlug, projectId), { options, reason })).data;
  }
  async saveCompanyLine(workspaceSlug: string, company_line: string): Promise<{ company_line: string }> {
    return (await this.patch(`/api/workspaces/${workspaceSlug}/document-settings/`, { company_line })).data;
  }
  getFileUrl(workspaceSlug: string, projectId: string, planId: string, isDownload = false) {
    return `${API_BASE_URL}${this.root(workspaceSlug, projectId)}${planId}/pdf/${isDownload ? "?download" : ""}`;
  }
}

export const customerPlanService = new CustomerPlanService();
