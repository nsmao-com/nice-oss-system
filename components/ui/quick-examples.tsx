"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { cn } from "@/lib/utils";

export type QuickExampleItem = {
  label: string;
  onSelect: () => void;
};

/** Compact chips for filling form fields with sample values. */
export function QuickExamples({
  label,
  items,
  className,
}: {
  label?: string;
  items: QuickExampleItem[];
  className?: string;
}) {
  const { t } = useI18n();
  const resolvedLabel = label ?? t("fetchUrl.examples.quickExamples");

  if (!items.length) return null;

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="text-[0.7rem] font-semibold uppercase tracking-wider text-muted">{resolvedLabel}</span>
      {items.map((item) => (
        <button
          className="rounded-full border border-border bg-white px-2.5 py-1 text-xs font-medium text-foreground transition hover:border-accent/40 hover:bg-accent/5 hover:text-accent"
          key={item.label}
          type="button"
          onClick={item.onSelect}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
