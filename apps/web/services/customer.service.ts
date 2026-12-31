/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { TCustomer, TProjectChange, TProjectProfile, TProjectProfileInput } from "@plane/types";
import { APIService } from "@/services/api.service";

class CustomerService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private root(workspaceSlug: string) {
    return `/api/workspaces/${workspaceSlug}/customers/`;
  }

  async list(workspaceSlug: string): Promise<TCustomer[]> {
    return (await this.get(this.root(workspaceSlug))).data;
  }
  async create(workspaceSlug: string, data: Partial<TCustomer>): Promise<TCustomer> {
    return (await this.post(this.root(workspaceSlug), data)).data;
  }
  async update(workspaceSlug: string, id: string, data: Partial<TCustomer>): Promise<TCustomer> {
    return (await this.patch(`${this.root(workspaceSlug)}${id}/`, data)).data;
  }
  async remove(workspaceSlug: string, id: string): Promise<void> {
    await this.delete(`${this.root(workspaceSlug)}${id}/`);
  }
  async saveLogo(workspaceSlug: string, id: string, logo: Blob | null): Promise<TCustomer> {
    const url = `${this.root(workspaceSlug)}${id}/logo/`;
    if (!logo) return (await this.delete(url)).data;
    const data = new FormData();
    data.append("logo", logo, "logo.png");
    return (await this.put(url, data)).data;
  }
  async profiles(workspaceSlug: string): Promise<TProjectProfile[]> {
    return (await this.get(`/api/workspaces/${workspaceSlug}/project-profiles/`)).data;
  }
  async saveProfile(workspaceSlug: string, projectId: string, data: TProjectProfileInput): Promise<TProjectProfile> {
    return (await this.patch(`/api/workspaces/${workspaceSlug}/projects/${projectId}/profile/`, data)).data;
  }
  async changes(workspaceSlug: string, projectId: string): Promise<TProjectChange[]> {
    return (await this.get(`/api/workspaces/${workspaceSlug}/projects/${projectId}/profile/changes/`)).data;
  }
}

export const customerService = new CustomerService();
