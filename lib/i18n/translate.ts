import type { Locale } from "@/lib/i18n/config";
import { DEFAULT_LOCALE } from "@/lib/i18n/config";
import { enMessages } from "@/lib/i18n/messages/en";
import { jaMessages } from "@/lib/i18n/messages/ja";
import { zhMessages, type MessageKey } from "@/lib/i18n/messages/zh";

const catalogs = {
  zh: zhMessages,
  ja: jaMessages,
  en: enMessages,
} as const;

export type TranslateValues = Record<string, string | number>;

export function translate(
  locale: Locale,
  key: MessageKey | string,
  values?: TranslateValues,
): string {
  const catalog = catalogs[locale] ?? catalogs[DEFAULT_LOCALE];
  const fallback = catalogs[DEFAULT_LOCALE];
  const template =
    (catalog as Record<string, string>)[key] ??
    (fallback as Record<string, string>)[key] ??
    key;

  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = values[name];
    return value == null ? match : String(value);
  });
}

export function isMessageKey(value: string): value is MessageKey {
  return Object.prototype.hasOwnProperty.call(zhMessages, value);
}

export function pathCrumbKeys(pathname: string): MessageKey[] {
  if (pathname === "/") return ["crumb.capacity", "crumb.dashboard", "crumb.overview"];
  if (pathname.startsWith("/buckets/") && pathname.includes("/settings")) {
    return ["crumb.storage", "crumb.buckets", "crumb.settings"];
  }
  if (pathname.startsWith("/buckets")) return ["crumb.storage", "crumb.buckets", "crumb.objects"];
  if (pathname.startsWith("/objects")) return ["crumb.storage", "crumb.inventory", "crumb.objects"];
  if (pathname.startsWith("/trash")) return ["crumb.storage", "crumb.recycle", "crumb.trash"];
  if (pathname.startsWith("/shares")) return ["crumb.delivery", "crumb.publicLinks", "crumb.shares"];
  if (pathname.startsWith("/downloads")) return ["crumb.insights", "crumb.analytics", "crumb.downloads"];
  if (pathname.startsWith("/activity")) return ["crumb.security", "crumb.audit", "crumb.activity"];
  if (pathname.startsWith("/account")) return ["crumb.account", "crumb.security", "crumb.profile"];
  if (pathname.startsWith("/docs")) return ["crumb.console", "crumb.docs", "crumb.overview"];
  if (pathname.startsWith("/admin/storage")) return ["crumb.admin", "crumb.storage", "crumb.overview"];
  if (pathname.startsWith("/admin/users")) return ["crumb.admin", "crumb.identity", "crumb.users"];
  if (pathname.startsWith("/admin/settings")) return ["crumb.admin", "crumb.policy", "crumb.settings"];
  if (pathname.startsWith("/admin/audit")) return ["crumb.admin", "crumb.security", "crumb.audit"];
  return ["crumb.console", "crumb.workspace", "crumb.overview"];
}
