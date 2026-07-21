"use client";

import type { ReactNode } from "react";

import { useI18n } from "@/components/i18n/locale-provider";
import { isMessageKey } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils";

function resolveText(raw: string | undefined, t: (key: string) => string) {
  if (!raw) return raw;
  return isMessageKey(raw) ? t(raw) : raw;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  const { t } = useI18n();
  const eyebrowText = resolveText(eyebrow, t) ?? eyebrow;
  const titleText = resolveText(title, t) ?? title;
  const descriptionText = resolveText(description, t);

  return (
    <header className={cn("mb-4 sm:mb-5", className)}>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">
            {eyebrowText}
          </p>
          <h1 className="mt-1.5 text-[1.75rem] font-bold tracking-tight text-foreground sm:text-[2rem]">
            {titleText}
          </h1>
          {descriptionText ? (
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">{descriptionText}</p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
