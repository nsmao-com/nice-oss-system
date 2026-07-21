import { cookies } from "next/headers";

import { DEFAULT_LOCALE, LOCALE_COOKIE, parseLocale, type Locale } from "@/lib/i18n/config";
import { translate, type TranslateValues } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/messages/zh";

export async function getRequestLocale(): Promise<Locale> {
  try {
    const jar = await cookies();
    return parseLocale(jar.get(LOCALE_COOKIE)?.value);
  } catch {
    return DEFAULT_LOCALE;
  }
}

export async function getTranslator() {
  const locale = await getRequestLocale();
  return {
    locale,
    t: (key: MessageKey | string, values?: TranslateValues) => translate(locale, key, values),
  };
}
