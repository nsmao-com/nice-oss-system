"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALE_META,
  LOCALES,
  parseLocale,
  type Locale,
} from "@/lib/i18n/config";
import { translate, type TranslateValues } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/messages/zh";

type I18nContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey | string, values?: TranslateValues) => string;
  locales: typeof LOCALES;
};

const I18nContext = createContext<I18nContextValue | null>(null);

function readCookieLocale(): Locale | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]*)`));
  return match ? parseLocale(decodeURIComponent(match[1])) : null;
}

function writeCookieLocale(locale: Locale) {
  const maxAge = 60 * 60 * 24 * 365;
  document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(locale)}; path=/; max-age=${maxAge}; samesite=lax`;
  try {
    window.localStorage.setItem(LOCALE_COOKIE, locale);
  } catch {
    // ignore quota / private mode
  }
}

function applyHtmlLang(locale: Locale) {
  document.documentElement.lang = LOCALE_META[locale].htmlLang;
}

export function LocaleProvider({
  initialLocale = DEFAULT_LOCALE,
  children,
}: {
  initialLocale?: Locale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  useEffect(() => {
    const fromCookie = readCookieLocale();
    let fromStorage: Locale | null = null;
    try {
      fromStorage = parseLocale(window.localStorage.getItem(LOCALE_COOKIE));
    } catch {
      fromStorage = null;
    }
    const next = fromCookie || fromStorage || initialLocale;
    setLocaleState(next);
    applyHtmlLang(next);
  }, [initialLocale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    writeCookieLocale(next);
    applyHtmlLang(next);
  }, []);

  const t = useCallback(
    (key: MessageKey | string, values?: TranslateValues) => translate(locale, key, values),
    [locale],
  );

  const value = useMemo(
    () => ({
      locale,
      setLocale,
      t,
      locales: LOCALES,
    }),
    [locale, setLocale, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used within LocaleProvider");
  }
  return context;
}

export function useT() {
  return useI18n().t;
}
