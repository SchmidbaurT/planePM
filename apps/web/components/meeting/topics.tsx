/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import { localText, useTranslation } from "@plane/i18n";
import type { TMeetingTopic } from "@plane/types";
import { cn } from "@plane/utils";
import { planningInputClass } from "@/components/project/view-controls";
import { useUser } from "@/hooks/store/user";
import { meetingService } from "@/services/meeting.service";
import { Nothing, Section } from "./parts";
import type { TSave } from "./use-meeting";

type Props = {
  workspaceSlug: string;
  projectId: string | null;
  topics: TMeetingTopic[];
  save: TSave;
  isReadOnly: boolean;
};

/** What someone wants to talk about. It can be entered all week long and stays until it is ticked off. */
export function Topics({ workspaceSlug, projectId, topics, save, isReadOnly }: Props) {
  const { t } = useTranslation();
  const { data: user } = useUser();
  const [text, setText] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    setIsSaving(true);
    if (await save(() => meetingService.addTopic(workspaceSlug, projectId, text.trim()))) setText("");
    setIsSaving(false);
  };

  return (
    <Section title={projectId ? localText("Topics") : localText("General topics")}>
      {topics.length === 0 && (
        <Nothing>
          {isReadOnly
            ? localText("There were none.")
            : localText("Write down at any time what should be talked about in the next meeting.")}
        </Nothing>
      )}
      <ul className="divide-y divide-subtle">
        {topics.map((topic) => (
          <li key={topic.id} className="group flex items-start gap-3 px-4 py-2 text-13">
            <input
              type="checkbox"
              id={`topic-${topic.id}`}
              className="mt-1"
              checked={topic.is_done}
              disabled={isReadOnly}
              onChange={(event) =>
                void save(() => meetingService.saveTopic(workspaceSlug, topic.id, { is_done: event.target.checked }))
              }
            />
            <label
              htmlFor={`topic-${topic.id}`}
              className={cn("min-w-0 flex-1 break-words", { "text-tertiary line-through": topic.is_done })}
            >
              {topic.text}
            </label>
            <span className="shrink-0 text-12 leading-5 text-tertiary">{topic.created_by_name}</span>
            {!isReadOnly && topic.created_by === user?.id && (
              <button
                type="button"
                className="rounded p-0.5 text-tertiary opacity-0 group-hover:opacity-100 hover:text-primary focus:opacity-100"
                aria-label={localText("Remove this topic")}
                title={localText("Remove this topic")}
                onClick={() => void save(() => meetingService.removeTopic(workspaceSlug, topic.id))}
              >
                <X size={14} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {!isReadOnly && (
        <form className="flex gap-2 border-t border-subtle px-4 py-2.5" onSubmit={(event) => void add(event)}>
          <input
            type="text"
            className={planningInputClass}
            maxLength={500}
            aria-label={localText("New topic")}
            placeholder={localText("New topic")}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button
            type="submit"
            className="shrink-0 rounded border border-subtle px-3 text-13 hover:bg-layer-1 disabled:opacity-50"
            disabled={!text.trim() || isSaving}
          >
            {t("add")}
          </button>
        </form>
      )}
    </Section>
  );
}
