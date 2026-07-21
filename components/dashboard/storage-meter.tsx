"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { ProgressBar } from "@heroui/react";

export function StorageMeter({ value, inverted = false }: { value: number; inverted?: boolean }) {
  const { t } = useI18n();
  const clamped = Math.max(0, Math.min(value, 100));

  return (
    <ProgressBar aria-label={t("storageMeter.ariaLabel", { percent: clamped.toFixed(1) })} value={clamped}>
      <ProgressBar.Track
        className={
          inverted
            ? "h-2 overflow-hidden rounded-full bg-white/25"
            : "h-2 overflow-hidden rounded-full bg-default"
        }
      >
        <ProgressBar.Fill
          className={
            inverted
              ? "h-full rounded-full bg-white"
              : "h-full rounded-full bg-accent"
          }
        />
      </ProgressBar.Track>
    </ProgressBar>
  );
}
