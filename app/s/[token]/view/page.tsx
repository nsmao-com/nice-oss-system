import { AlertTriangle, FolderOpen } from "lucide-react";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";

import { Brand } from "@/components/brand";
import { PageReveal } from "@/components/motion/page-reveal";
import { PublicSharePanel } from "@/components/share/public-share-panel";
import { ObjectStatus, ShareType } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { AppError } from "@/lib/http/errors";
import { getClientIpFromHeaderMap } from "@/lib/http/request";
import { verifyShareGrant } from "@/lib/security/crypto";
import { normalizeShareToken, requireUsableShare, shareGrantCookieName } from "@/lib/shares";
import { getTranslator } from "@/lib/i18n/server";
import { objectKeyMatchesSharePrefix } from "@/lib/shares-prefix";

type PageProps = { params: Promise<{ token: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("share.public.detailTitle"), robots: { index: false, follow: false } };
}

export default async function PublicShareViewPage({ params }: PageProps) {
  const { t } = await getTranslator();
  const { token: rawToken } = await params;
  const token = normalizeShareToken(rawToken);
  const clientIp = getClientIpFromHeaderMap(await headers());

  try {
    const share = await requireUsableShare(token, clientIp);
    const passwordProtected = Boolean(share.passwordHash);
    let unlocked = !passwordProtected;

    if (passwordProtected) {
      const grant = (await cookies()).get(shareGrantCookieName(share.id))?.value;
      unlocked = verifyShareGrant(grant, share.id);
    }

    if (share.shareType === ShareType.PREFIX) {
      const objects =
        unlocked && share.bucketId
          ? (
              await db.storageObject.findMany({
                where: { bucketId: share.bucketId, status: ObjectStatus.ACTIVE },
                orderBy: { objectKey: "asc" },
                take: 500,
                select: {
                  objectKey: true,
                  originalName: true,
                  sizeBytes: true,
                  mimeType: true,
                },
              })
            ).filter((object) => objectKeyMatchesSharePrefix(object.objectKey, share.prefix ?? ""))
          : [];

      return (
        <main className="flex min-h-screen flex-col items-center bg-background px-4 py-10 sm:px-6 sm:py-16">
          <Brand className="mb-10" href="/login" />
          <PageReveal className="w-full max-w-3xl rounded-3xl border border-border bg-white p-8 shadow-lg">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/10 text-accent">
                <FolderOpen className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">{t("share.public.directoryTitle")}</h1>
                <p className="mt-1 text-sm text-muted">
                  {share.bucket?.name} · {share.prefix || "/"}
                </p>
              </div>
            </div>

            {!unlocked ? (
              <p className="mt-6 text-sm text-muted">{t("share.public.passwordRequired")}</p>
            ) : objects.length ? (
              <ul className="mt-6 divide-y divide-border rounded-2xl border border-border">
                {objects.map((object) => (
                  <li key={object.objectKey} className="flex items-center justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{object.originalName}</p>
                      <p className="truncate font-mono text-xs text-muted">{object.objectKey}</p>
                    </div>
                    <a
                      className="shrink-0 text-sm font-semibold text-accent hover:underline"
                      href={`/api/share/${encodeURIComponent(token)}/download?objectKey=${encodeURIComponent(object.objectKey)}`}
                    >
                      {t("action.download")}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-6 text-sm text-muted">{t("share.public.noFiles")}</p>
            )}
          </PageReveal>
        </main>
      );
    }

    if (!share.object) {
      throw new AppError("分享对象不可用", 410, "SHARE_INACTIVE");
    }

    return (
      <main className="flex min-h-screen flex-col items-center bg-[radial-gradient(circle_at_top,color-mix(in_oklab,var(--accent)_14%,transparent),transparent_45%),var(--background)] px-4 py-10 sm:px-6 sm:py-16">
        <Brand className="mb-10" href="/login" />
        <PageReveal className="flex w-full justify-center">
          <PublicSharePanel
            createdBy={share.createdBy.displayName}
            downloadCount={share.downloadCount}
            expiresAt={share.expiresAt?.toISOString() ?? null}
            fileName={share.object.originalName}
            initiallyUnlocked={unlocked}
            maxDownloads={share.maxDownloads}
            mimeType={share.object.mimeType}
            passwordProtected={passwordProtected}
            sizeBytes={share.object.sizeBytes.toString()}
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
