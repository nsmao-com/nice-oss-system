"use client";

import { SoftTooltip } from "@/components/ui/soft-tooltip";
import { useI18n } from "@/components/i18n/locale-provider";
import { LOCALE_META, type Locale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({ className }: { className?: string }) {
  const { locale, setLocale, locales, t } = useI18n();

  return (
    <SoftTooltip content={t("shell.language")} placement="bottom">
      <div
        aria-label={t("shell.language")}
        className={cn(
          "inline-flex h-11 items-center rounded-full bg-white p-1 shadow-[0_1px_2px_rgba(28,36,48,0.04)]",
          className,
        )}
        role="group"
      >
        {locales.map((item) => {
          const active = item === locale;
          return (
            <button
              aria-pressed={active}
              className={cn(
                "min-w-9 rounded-full px-2.5 py-1.5 text-xs font-semibold transition",
                active
                  ? "bg-[#2a3340] text-white shadow-sm"
                  : "text-muted hover:text-foreground",
              )}
              key={item}
              type="button"
              onClick={() => setLocale(item as Locale)}
            >
              {LOCALE_META[item].short}
            </button>
          );
        })}
      </div>
    </SoftTooltip>
  );
}
