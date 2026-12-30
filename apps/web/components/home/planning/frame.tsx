/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import { localText, useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";

/** The same frame around every planning widget: a title that leads to the whole list, and the state while loading. */
export function PlanningWidget({
  title,
  href,
  isLoading,
  error,
  action,
  children,
}: {
  title: string;
  href?: string;
  isLoading: boolean;
  error?: unknown;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section className="min-w-0">
      <div className="mb-2 flex min-h-7 items-center justify-between gap-2">
        <h3 className="text-body-sm-semibold text-tertiary">{title}</h3>
        <span className="flex items-center gap-3">
          {action}
          {href && (
            <Link
              to={href}
              className="flex items-center gap-1 text-12 whitespace-nowrap text-accent-primary hover:underline"
            >
              {localText("Show all")}
              <ArrowRight size={12} />
            </Link>
          )}
        </span>
      </div>
      <div className="rounded-lg border border-subtle bg-surface-1">
        {error ? (
          <p role="alert" className="p-4 text-13 text-danger-primary">
            {t("planning.error")}
          </p>
        ) : isLoading ? (
          <p role="status" className="p-4 text-13 text-secondary">
            {t("loading")}
          </p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

export function NothingToDo({ children }: { children: ReactNode }) {
  return <p className="p-4 text-13 text-secondary">{children}</p>;
}

type TCount = { key: string; label: string; count: number; isUrgent?: boolean };

/** Numbers that open the list behind them right below */
export function CountTabs({
  counts,
  active,
  onChange,
}: {
  counts: TCount[];
  active: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="flex divide-x divide-subtle border-b border-subtle">
      {counts.map(({ key, label, count, isUrgent }) => (
        <button
          key={key}
          type="button"
          aria-pressed={active === key}
          className={cn("min-w-0 flex-1 px-4 py-2.5 text-left first:rounded-tl-lg last:rounded-tr-lg", {
            "bg-accent-subtle": active === key,
            "hover:bg-layer-1": active !== key,
          })}
          onClick={() => onChange(key)}
        >
          <span
            className={cn("block text-20 font-semibold tabular-nums", {
              "text-danger-primary": isUrgent && count > 0,
              "text-tertiary": count === 0,
            })}
          >
            {count}
          </span>
          <span className="block truncate text-12 text-secondary" title={label}>
            {label}
          </span>
        </button>
      ))}
    </div>
  );
}
