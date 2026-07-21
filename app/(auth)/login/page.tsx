import { DatabaseZap, KeyRound, Link2, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/login-form";
import { Brand } from "@/components/brand";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { PageReveal } from "@/components/motion/page-reveal";
import { getCurrentUser } from "@/lib/auth/session";
import { getTranslator } from "@/lib/i18n/server";
import { isInstalled } from "@/lib/installation";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("auth.login.title") };
}

export default async function LoginPage() {
  if (!(await isInstalled())) redirect("/setup");
  if (await getCurrentUser()) redirect("/");

  const { t } = await getTranslator();
  const capabilities = [
    { icon: DatabaseZap, label: t("auth.login.featureStreamTitle"), desc: t("auth.login.featureStreamDesc") },
    { icon: Link2, label: t("auth.login.featureShareTitle"), desc: t("auth.login.featureShareDesc") },
    { icon: ShieldCheck, label: t("auth.login.featureAuditTitle"), desc: t("auth.login.featureAuditDesc") },
  ];

  return (
    <main className="min-h-screen bg-[var(--background)] p-3 sm:p-5">
      <div className="mx-auto grid min-h-[calc(100vh-1.5rem)] max-w-[1480px] overflow-hidden rounded-[2.1rem] bg-[var(--shell-stage)] shadow-[0_24px_70px_rgba(28,36,48,0.14)] sm:min-h-[calc(100vh-2.5rem)] lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative hidden overflow-hidden p-10 lg:flex lg:flex-col lg:justify-between lg:p-12">
          <div className="absolute inset-6 rounded-[1.8rem] bg-white shadow-[0_1px_2px_rgba(28,36,48,0.03),0_16px_40px_rgba(28,36,48,0.06)]" />
          <div className="relative z-10">
            <Brand href="/login" />
          </div>

          <PageReveal className="relative z-10 max-w-xl px-2">
            <p className="mb-5 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
              Storage console
            </p>
            <h1 className="text-balance text-[clamp(2.8rem,5vw,4.8rem)] font-bold leading-[0.95] tracking-tight text-foreground">
              {t("auth.login.heroTitleLine1")}
              <br />
              {t("auth.login.heroTitleLine2")}
            </h1>
            <p className="mt-6 max-w-md text-base leading-7 text-muted">{t("auth.login.heroDescription")}</p>
          </PageReveal>

          <div className="relative z-10 grid grid-cols-3 gap-3 px-2">
            {capabilities.map(({ icon: Icon, label, desc }) => (
              <div className="rounded-2xl border border-[#eef1f6] bg-[#fbfcfe] p-4" key={label}>
                <Icon className="mb-3 h-5 w-5 text-[#2a3340]" aria-hidden="true" />
                <p className="text-sm font-semibold text-foreground">{label}</p>
                <p className="mt-1 text-xs text-muted">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex items-center justify-center px-6 py-12 sm:px-12 lg:px-16">
          <PageReveal className="w-full max-w-[28rem]">
            <div className="mb-6 flex items-center justify-between gap-3">
              <Brand className="lg:hidden" href="/login" />
              <LanguageSwitcher className="ml-auto" />
            </div>
            <div className="mb-6 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#2a3340] shadow-[0_6px_16px_rgba(28,36,48,0.08)]">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Secure console</p>
            <h2 className="mt-3 text-4xl font-bold tracking-tight">{t("auth.login.welcomeTitle")}</h2>
            <p className="mt-3 text-base leading-7 text-muted">{t("auth.login.welcomeDescription")}</p>
            <LoginForm />
            <p className="mt-8 text-center font-mono text-[0.66rem] uppercase tracking-[0.11em] text-muted tabular-nums">
              HttpOnly session · role guard · audit trail
            </p>
          </PageReveal>
        </section>
      </div>
    </main>
  );
}
