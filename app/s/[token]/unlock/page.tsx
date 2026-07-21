import { AlertTriangle } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { Brand } from "@/components/brand";
import { PageReveal } from "@/components/motion/page-reveal";
import { PublicSharePanel } from "@/components/share/public-share-panel";
import { AppError } from "@/lib/http/errors";
import { getClientIpFromHeaderMap } from "@/lib/http/request";
import { ShareType } from "@/generated/prisma/enums";
import { getTranslator } from "@/lib/i18n/server";
import { normalizeShareToken, requireUsableShare, shareDisplayLabel } from "@/lib/shares";

type PageProps = { params: Promise<{ token: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("share.public.title"), robots: { index: false, follow: false } };
}

export default async function PublicShareUnlockPage({ params }: PageProps) {
  const { t } = await getTranslator();
  const { token: rawToken } = await params;
  const token = normalizeShareToken(rawToken);
  const clientIp = getClientIpFromHeaderMap(await headers());

  try {
    const share = await requireUsableShare(token, clientIp);

    // No password → go straight to download endpoint (same as public direct link).
    if (!share.passwordHash) {
      redirect(`/s/${encodeURIComponent(token)}`);
    }

    const isPrefix = share.shareType === ShareType.PREFIX;

    return (
      <main className="flex min-h-screen flex-col items-center bg-[radial-gradient(circle_at_top,color-mix(in_oklab,var(--accent)_14%,transparent),transparent_45%),var(--background)] px-4 py-10 sm:px-6 sm:py-16">
        <Brand className="mb-10" href="/login" />
        <PageReveal className="flex w-full justify-center">
          <PublicSharePanel
            createdBy={share.createdBy.displayName}
            downloadCount={share.downloadCount}
            expiresAt={share.expiresAt?.toISOString() ?? null}
            fileName={shareDisplayLabel(share)}
            initiallyUnlocked={false}
            maxDownloads={share.maxDownloads}
            mimeType={isPrefix ? "application/x-directory" : share.object!.mimeType}
            passwordProtected
            sizeBytes={isPrefix ? "0" : share.object!.sizeBytes.toString()}
            token={token}
          />
        </PageReveal>
      </main>
    );
  } catch (error) {
    const message = error instanceof AppError ? error.message : t("share.public.unavailableFallback");

    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
        <Brand className="mb-10" href="/login" />
        <PageReveal className="w-full max-w-md rounded-3xl border border-border bg-white p-8 text-center shadow-lg">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-3xl bg-danger/15 text-danger">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight">{t("share.public.unavailableTitle")}</h1>
          <p className="mt-3 text-sm leading-6 text-muted">{message}</p>
        </PageReveal>
      </main>
    );
  }
}
