import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";

import { LocaleProvider } from "@/components/i18n/locale-provider";
import { AppToastProvider } from "@/components/ui/app-toast-provider";
import { LOCALE_META } from "@/lib/i18n/config";
import { getRequestLocale } from "@/lib/i18n/server";

import "./globals.css";

const misans = localFont({
  src: [
    { path: "../fonts/MiSans-Thin.ttf", weight: "100", style: "normal" },
    { path: "../fonts/MiSans-Light.ttf", weight: "300", style: "normal" },
    { path: "../fonts/MiSans-Normal.ttf", weight: "400", style: "normal" },
    { path: "../fonts/MiSans-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-misans",
  display: "swap",
  fallback: ["Microsoft YaHei UI", "PingFang SC", "sans-serif"],
});

export const metadata: Metadata = {
  title: {
    default: "Nice OSS",
    template: "%s · Nice OSS",
  },
  description: "Soft SaaS style object storage console.",
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#dfe3ea",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getRequestLocale();

  return (
    <html lang={LOCALE_META[locale].htmlLang} data-theme="default">
      <body className={`${misans.variable} font-sans antialiased`}>
        <LocaleProvider initialLocale={locale}>
          {children}
          <AppToastProvider />
        </LocaleProvider>
      </body>
    </html>
  );
}
