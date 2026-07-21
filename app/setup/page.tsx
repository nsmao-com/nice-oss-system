import { Check, Database, FolderLock, Link2, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SetupForm } from "@/components/auth/setup-form";
import { Brand } from "@/components/brand";
import { PageReveal } from "@/components/motion/page-reveal";
import { isInstalled } from "@/lib/installation";
import { getTranslator } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.setup.title") };
}

export default async function SetupPage() {
  const { t } = await getTranslator();
  if (await isInstalled()) redirect("/login");

  const setupItems = [
    { icon: ShieldCheck, text: t("page.setup.itemAdmin") },
    { icon: Database, text: t("page.setup.itemDatabase") },
    { icon: FolderLock, text: t("page.setup.itemStorage") },
    { icon: Link2, text: t("page.setup.itemShares") },
  ];

  return (
    <main className="min-h-screen bg-[var(--background)] px-4 py-8 sm:px-8 sm:py-12">
      <PageReveal className="mx-auto max-w-6xl">
        <div className="mb-10 flex items-center justify-between">
          <Brand href="/setup" />
          <span className="rounded-full bg-white px-3 py-2 text-xs font-semibold uppercase tracking-widest text-muted shadow-sm">
            First run
          </span>
        </div>

        <div className="grid overflow-hidden rounded-[2.1rem] bg-[var(--shell-stage)] shadow-[0_24px_70px_rgba(28,36,48,0.14)] lg:grid-cols-[0.78fr_1.22fr]">
          <aside className="relative overflow-hidden p-8 sm:p-10">
            <div className="absolute inset-5 rounded-[1.6rem] bg-white shadow-[0_1px_2px_rgba(28,36,48,0.03),0_16px_40px_rgba(28,36,48,0.06)]" />
            <div className="relative z-10">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
              Setup protocol
            </p>
            <h1 className="mt-4 max-w-xs text-4xl font-bold leading-[0.95] tracking-tight text-foreground sm:text-5xl">
              {t("page.setup.heroTitle")}
            </h1>
            <div className="mt-10 space-y-3">
              {setupItems.map(({ icon: Icon, text }, index) => (
                <div
                  className="flex items-center rounded-2xl border border-[#eef1f6] bg-[#fbfcfe] p-4"
                  key={text}
                >
                  <span className="mr-3 flex h-8 w-8 items-center justify-center rounded-xl bg-white font-mono text-xs tabular-nums shadow-sm">
                    0{index + 1}
                  </span>
                  <Icon className="mr-3 h-4 w-4 text-[#2a3340]" aria-hidden="true" />
                  <span className="text-sm text-foreground">{text}</span>
                  <Check className="ml-auto h-4 w-4 text-[#2f7a49]" aria-hidden="true" />
                </div>
              ))}
            </div>
            </div>
          </aside>

          <section className="p-7 sm:p-10 lg:p-12">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Administrator</p>
            <h2 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">{t("page.setup.adminTitle")}</h2>
            <p className="mt-4 max-w-2xl leading-7 text-muted">{t("page.setup.adminDescription")}</p>
            <SetupForm />
          </section>
        </div>
      </PageReveal>
    </main>
  );
}
