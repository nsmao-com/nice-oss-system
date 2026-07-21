"use client";

import Link from "next/link";

import { useI18n } from "@/components/i18n/locale-provider";
import { cn } from "@/lib/utils";

type BrandProps = {
  compact?: boolean;
  href?: string;
  className?: string;
};

export function Brand({ compact = false, href = "/", className }: BrandProps) {
  const { t } = useI18n();

  return (
    <Link className={cn("inline-flex items-center", className)} href={href} aria-label={t("brand.home")}>
      <span
        className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white text-sm font-bold text-[#2a3340] shadow-[0_6px_16px_rgba(28,36,48,0.08)]"
        aria-hidden="true"
      >
        N
      </span>
      {!compact ? (
        <span className="ml-2.5 leading-none">
          <span className="block text-[0.95rem] font-bold tracking-tight">Nice OSS</span>
          <span className="mt-1 block text-[0.58rem] font-semibold uppercase tracking-[0.14em] text-muted">
            Object Storage
          </span>
        </span>
      ) : null}
    </Link>
  );
}
