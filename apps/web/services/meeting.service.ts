/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { TClosedMeeting, TMeeting, TMeetingProject, TMeetingTopic } from "@plane/types";
import { APIService } from "@/services/api.service";

class MeetingService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private root(workspaceSlug: string) {
    return `/api/workspaces/${workspaceSlug}/meetings/`;
  }

  async current(workspaceSlug: string): Promise<TMeeting> {
    return (await this.get(`${this.root(workspaceSlug)}current/`)).data;
  }
  async closed(workspaceSlug: string): Promise<TClosedMeeting[]> {
    return (await this.get(this.root(workspaceSlug))).data;
  }
  async minutes(workspaceSlug: string, meetingId: string): Promise<TMeeting> {
    return (await this.get(`${this.root(workspaceSlug)}${meetingId}/`)).data;
  }
  async saveParticipants(workspaceSlug: string, participants: string): Promise<void> {
    await this.patch(`${this.root(workspaceSlug)}current/`, { participants });
  }
  async saveProject(
    workspaceSlug: string,
    projectId: string,
    data: Partial<Pick<TMeetingProject, "note" | "is_discussed">>
  ): Promise<void> {
    await this.patch(`${this.root(workspaceSlug)}current/projects/${projectId}/`, data);
  }
  async addTopic(workspaceSlug: string, project_id: string | null, text: string): Promise<TMeetingTopic> {
    return (await this.post(`${this.root(workspaceSlug)}topics/`, { project_id, text })).data;
  }
  async saveTopic(workspaceSlug: string, id: string, data: { text?: string; is_done?: boolean }): Promise<void> {
    await this.patch(`${this.root(workspaceSlug)}topics/${id}/`, data);
  }
  async removeTopic(workspaceSlug: string, id: string): Promise<void> {
    await this.delete(`${this.root(workspaceSlug)}topics/${id}/`);
  }
  /** The task has to be there already, this only says that it was decided in the meeting */
  async addDecision(workspaceSlug: string, issue_id: string): Promise<void> {
    await this.post(`${this.root(workspaceSlug)}decisions/`, { issue_id });
  }
  async close(workspaceSlug: string): Promise<TClosedMeeting> {
    return (await this.post(`${this.root(workspaceSlug)}current/close/`)).data;
  }
  async reopen(workspaceSlug: string, meetingId: string): Promise<void> {
    await this.post(`${this.root(workspaceSlug)}${meetingId}/reopen/`);
  }
  getPdfUrl(workspaceSlug: string, meetingId?: string) {
    return `${API_BASE_URL}${this.root(workspaceSlug)}${meetingId ?? "current"}/pdf/`;
  }
}

export const meetingService = new MeetingService();
