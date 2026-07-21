"use client";

import type { ReactNode } from "react";

import { useI18n } from "@/components/i18n/locale-provider";
import { isMessageKey } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils";

function resolveText(raw: string | undefined, t: (key: string) => string) {
  if (!raw) return raw;
  return isMessageKey(raw) ? t(raw) : raw;
}

export function Panel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "soft-hover overflow-hidden rounded-[1.75rem] border border-white/70 bg-white shadow-[0_1px_2px_rgba(28,36,48,0.04),0_10px_30px_rgba(28,36,48,0.05)]",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function PanelHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  const { t } = useI18n();
  const eyebrowText = resolveText(eyebrow, t);
  const titleText = resolveText(title, t) ?? title;
  const descriptionText = resolveText(description, t);

  return (
    <div
      className={cn(
        "flex flex-col gap-2 border-b border-[#eef1f6] bg-white px-5 py-4 sm:flex-row sm:items-end sm:justify-between sm:px-6",
        className,
      )}
    >
      <div className="min-w-0 pr-2">
        {eyebrowText ? (
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">
            {eyebrowText}
          </p>
        ) : null}
        <h2 className="mt-1 text-lg font-bold tracking-tight text-foreground">{titleText}</h2>
        {descriptionText ? <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">{descriptionText}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const labelText = resolveText(label, t) ?? label;
  const hintText = resolveText(hint, t);

  return (
    <div
      className={cn(
        "soft-hover rounded-[1.5rem] border border-white/80 bg-white p-4 shadow-[0_1px_2px_rgba(28,36,48,0.04),0_8px_24px_rgba(28,36,48,0.04)]",
        className,
      )}
    >
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">{labelText}</p>
      <div className="mt-1.5 text-xl font-bold tracking-tight text-foreground">{value}</div>
      {hintText ? <p className="mt-1 text-xs leading-5 text-muted">{hintText}</p> : null}
    </div>
  );
}
