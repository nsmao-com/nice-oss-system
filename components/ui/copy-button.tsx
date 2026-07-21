"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button } from "@heroui/react";
import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { notifyError, notifySuccess } from "@/lib/client/notify";

export function CopyButton({
  value,
  label,
  size = "sm",
  variant = "secondary",
  className,
  successMessage,
}: {
  value: string;
  label?: string;
  size?: "sm" | "md" | "lg";
  variant?: "secondary" | "ghost" | "primary" | "danger-soft";
  className?: string;
  successMessage?: string;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const resolvedLabel = label ?? t("common.copy");
  const resolvedSuccessMessage = successMessage ?? t("common.copiedToClipboard");

  async function copy() {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      notifySuccess(resolvedSuccessMessage);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      notifyError(t("common.copyFailed"), t("common.clipboardDenied"));
    }
  }

  return (
    <Button className={className} size={size} type="button" variant={variant} onPress={() => void copy()}>
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {copied ? t("common.copied") : resolvedLabel}
    </Button>
  );
}
