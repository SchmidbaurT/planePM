/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { keyBy, omit, sortBy } from "lodash-es";
import { action, computed, makeObservable, observable, runInAction } from "mobx";
import { computedFn } from "mobx-utils";
import type { TCustomer, TLogoProps, TProjectProfile, TProjectProfileInput } from "@plane/types";
import { getFileURL } from "@plane/utils";
import { customerService } from "@/services/customer.service";

/** The customers of the open workspace, and our own details of its projects. */
export class ProjectProfileStore {
  customerMap: Record<string, TCustomer> = {};
  profileMap: Record<string, TProjectProfile> = {};
  isLoaded = false;

  constructor() {
    makeObservable(this, {
      customerMap: observable,
      profileMap: observable,
      isLoaded: observable.ref,
      customers: computed,
      fetchProjectProfiles: action,
    });
  }

  get customers(): TCustomer[] {
    return sortBy(Object.values(this.customerMap), ({ name }) => name.toLocaleLowerCase());
  }

  /** A project without details of its own has the default ones */
  getProfile = computedFn(
    (projectId: string | null | undefined): TProjectProfile =>
      this.profileMap[projectId ?? ""] ?? {
        project_id: projectId ?? "",
        customer_id: null,
        uses_customer_logo: true,
        number_switchgear: "",
        number_systems: "",
        kind: "",
        corrosion: "",
        corrosion_note: "",
        color_ral: "",
        color_note: "",
        approved_at: null,
        approved_by_name: null,
        approval_note: "",
      }
  );

  getCustomerOf = computedFn((projectId: string | null | undefined): TCustomer | undefined => {
    const { customer_id } = this.getProfile(projectId);
    return customer_id ? this.customerMap[customer_id] : undefined;
  });

  /** The logo that stands for the project instead of its symbol, if there is one */
  getLogoOf = computedFn((projectId: string): TLogoProps | undefined => {
    const customer = this.getCustomerOf(projectId);
    const url = customer?.logo_url && getFileURL(customer.logo_url);
    if (!url || !this.getProfile(projectId).uses_customer_logo) return undefined;
    return { in_use: "image", image: { url, name: customer.name } };
  });

  /** What a project can be found by apart from its name */
  getSearchTexts = computedFn((projectId: string): string[] => {
    const { number_switchgear, number_systems } = this.getProfile(projectId);
    return [number_switchgear, number_systems, this.getCustomerOf(projectId)?.name ?? ""].filter(Boolean);
  });

  fetchProjectProfiles = async (workspaceSlug: string) => {
    const [customers, profiles] = await Promise.all([
      customerService.list(workspaceSlug),
      customerService.profiles(workspaceSlug),
    ]);
    runInAction(() => {
      this.customerMap = keyBy(customers, "id");
      this.profileMap = keyBy(profiles, "project_id");
      this.isLoaded = true;
    });
  };

  private setCustomer = (customer: TCustomer) => {
    runInAction(() => {
      this.customerMap[customer.id] = customer;
    });
    return customer;
  };

  /** The logo is only sent when it has changed: a picture for a new one, null to remove it */
  saveCustomer = async (
    workspaceSlug: string,
    customerId: string | undefined,
    data: Partial<TCustomer>,
    logo?: Blob | null
  ) => {
    const customer = this.setCustomer(
      customerId
        ? await customerService.update(workspaceSlug, customerId, data)
        : await customerService.create(workspaceSlug, data)
    );
    return logo === undefined
      ? customer
      : this.setCustomer(await customerService.saveLogo(workspaceSlug, customer.id, logo));
  };

  deleteCustomer = async (workspaceSlug: string, customerId: string) => {
    await customerService.remove(workspaceSlug, customerId);
    runInAction(() => {
      this.customerMap = omit(this.customerMap, customerId);
    });
  };

  updateProfile = async (workspaceSlug: string, projectId: string, data: TProjectProfileInput) => {
    const before = this.getProfile(projectId);
    const set = (profile: TProjectProfile) =>
      runInAction(() => {
        this.profileMap[projectId] = profile;
      });
    // The time and the person of an approval are filled in by the server
    const { is_approved: _isApproved, ...shown } = data;
    set({ ...before, ...shown });
    try {
      set(await customerService.saveProfile(workspaceSlug, projectId, data));
    } catch (error) {
      set(before);
      throw error;
    }
  };
}
