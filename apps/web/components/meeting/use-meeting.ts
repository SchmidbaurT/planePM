/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect } from "react";
import useSWR from "swr";
import { setToast } from "@plane/blocks/toast";
import { localText, useTranslation } from "@plane/i18n";
import { hasPendingIssueWrites, onIssueWrite } from "@/helpers/issue-writes";
import { meetingService } from "@/services/meeting.service";

/** Runs a change and loads the meeting again. Says whether it has worked. */
export type TSave = (change: () => Promise<unknown>) => Promise<boolean>;

/** Others write at the same time, so what they have entered appears by itself */
const REFRESH = 20_000;

export const useMeeting = (workspaceSlug: string, meetingId: string | null) => {
  const { t } = useTranslation();
  const { data, error, mutate } = useSWR(
    ["meeting", workspaceSlug, meetingId ?? "current"],
    () => (meetingId ? meetingService.minutes(workspaceSlug, meetingId) : meetingService.current(workspaceSlug)),
    meetingId ? { revalidateOnFocus: false } : { refreshInterval: REFRESH }
  );
  const { data: closed, mutate: reloadClosed } = useSWR(["meetings", workspaceSlug], () =>
    meetingService.closed(workspaceSlug)
  );

  // A task that is changed at the side changes what there is to talk about
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = onIssueWrite((step) => {
      if (step !== "end") return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!hasPendingIssueWrites()) void mutate();
      }, 300);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [mutate]);

  const save: TSave = useCallback(
    async (change) => {
      try {
        await change();
        await mutate();
        return true;
      } catch {
        setToast({
          type: "error",
          title: t("error"),
          message: localText("The change could not be saved. Please reload the page and try again."),
        });
        return false;
      }
    },
    [mutate, t]
  );
  return { meeting: data, error, closed: closed ?? [], save, reload: mutate, reloadClosed };
};
