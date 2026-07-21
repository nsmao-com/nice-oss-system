"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Check, X } from "lucide-react";

import { evaluatePasswordStrength } from "@/lib/security/password-strength";
import { cn } from "@/lib/utils";

const toneByScore = [
  "bg-default text-muted",
  "bg-danger/15 text-danger",
  "bg-warning/20 text-warning-foreground",
  "bg-accent/15 text-accent",
  "bg-success/15 text-success",
] as const;

const barByScore = [
  "bg-default",
  "bg-danger",
  "bg-warning",
  "bg-accent",
  "bg-success",
] as const;

export function PasswordStrength({ password }: { password: string }) {
  const { t } = useI18n();
  const result = evaluatePasswordStrength(password);

  return (
    <div className="rounded-2xl border border-border bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted">{t("password.strength")}</p>
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-[0.68rem] font-semibold",
            toneByScore[result.score],
          )}
        >
          {t(result.labelKey)}
        </span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white">
        <div
          className={cn("h-full rounded-full transition-all duration-300", barByScore[result.score])}
          style={{ width: `${result.percent}%` }}
        />
      </div>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {result.checks.map((check) => (
          <li
            key={check.id}
            className={cn(
              "flex items-center gap-2 text-xs",
              check.passed ? "text-success" : "text-muted",
            )}
          >
            {check.passed ? (
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            {t(check.labelKey)}
          </li>
        ))}
      </ul>
    </div>
  );
}
