/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo } from "react";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { EMPTY_CALENDAR, getCalendarDays } from "@/helpers/work-calendar";
import { workCalendarService } from "@/services/work-calendar.service";

/** Public holidays and company vacations of the workspace that is open. */
export const useWorkCalendar = () => {
  const { workspaceSlug } = useParams();
  const slug = workspaceSlug?.toString();
  const { data, error, mutate } = useSWR(
    slug ? ["work-calendar", slug] : null,
    ([, key]) => workCalendarService.load(key),
    {
      // Many places ask for it and it hardly ever changes
      dedupingInterval: 60_000,
      revalidateOnFocus: false,
    }
  );
  const days = useMemo(() => (data ? getCalendarDays(data) : EMPTY_CALENDAR), [data]);
  return { calendar: data, days, error, reload: () => mutate() };
};
