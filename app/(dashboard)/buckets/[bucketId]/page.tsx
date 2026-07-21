import { ArrowLeft, Settings2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BucketActions } from "@/components/buckets/bucket-actions";
import { BucketObjectBrowser } from "@/components/buckets/bucket-object-browser";
import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import { UploadPanel } from "@/components/objects/upload-panel";
import { LinkButton } from "@/components/ui/link-button";
import { Panel, PanelHeader, StatTile } from "@/components/ui/panel";
import { ObjectStatus, UserRole } from "@/generated/prisma/enums";
import { requirePageUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { formatBytes } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";
import { getSystemPolicy } from "@/lib/system-policy";
import { breadcrumbFromPrefix, listPrefixContents, normalizePrefix } from "@/lib/storage/prefix";

type PageProps = {
  params: Promise<{ bucketId: string }>;
  searchParams: Promise<{ prefix?: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { t } = await getTranslator();
  const { bucketId } = await params;
  const bucket = await db.bucket.findUnique({ where: { id: bucketId }, select: { name: true } });
  return { title: bucket?.name ?? t("page.bucketObjects.metadataTitle") };
}

export default async function BucketDetailPage({ params, searchParams }: PageProps) {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const { bucketId } = await params;
  const query = await searchParams;
  const prefix = normalizePrefix(query.prefix);

  const bucket = await db.bucket.findFirst({
    where: {
      id: bucketId,
      ...(user.role === UserRole.ADMIN ? {} : { ownerId: user.id }),
    },
    include: { owner: { select: { displayName: true, username: true } } },
  });

  if (!bucket) notFound();

  const objects = await db.storageObject.findMany({
    where: { bucketId: bucket.id },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  const activeObjects = objects.filter((item) => item.status === ObjectStatus.ACTIVE);
  const activeCount = activeObjects.length;
  const usedBytes = activeObjects.reduce((sum, item) => sum + item.sizeBytes, BigInt(0));
  const archived = bucket.status === "ARCHIVED";
  const listed = listPrefixContents(objects, prefix);
  const crumbs = breadcrumbFromPrefix(prefix);
  const policy = await getSystemPolicy();

  return (
    <PageReveal>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <LinkButton href="/buckets" size="sm" variant="ghost">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t("page.bucketObjects.backToBuckets")}
        </LinkButton>
        <LinkButton href={`/buckets/${bucket.id}/settings`} size="sm" variant="secondary">
          <Settings2 className="h-4 w-4" aria-hidden="true" />
          {t("page.bucketObjects.settingsLink")}
        </LinkButton>
      </div>

      <PageHeader
        eyebrow={archived ? "page.bucketObjects.archivedEyebrow" : "page.bucketObjects.eyebrow"}
        title={bucket.name}
        description={bucket.description || t("page.bucketObjects.browserDescription")}
        actions={
          <BucketActions
            allowDelete
            bucketId={bucket.id}
            bucketName={bucket.name}
            showSettings
            status={bucket.status}
          />
        }
      />

      <section className="mt-5 grid gap-3 sm:grid-cols-3">
        <StatTile label={t("field.slug")} value={<span className="font-mono text-base tabular-nums">{bucket.slug}</span>} />
        <StatTile label={t("page.bucketObjects.statObjects")} value={activeCount} />
        <StatTile label={t("page.bucketObjects.statStored")} value={formatBytes(usedBytes)} />
      </section>

      {user.role === UserRole.ADMIN ? (
        <p className="mt-3 text-sm text-muted">
          {t("page.bucketObjects.ownerLine", {
            name: bucket.owner.displayName,
            username: bucket.owner.username,
          })}
        </p>
      ) : null}

      <section className="mt-6">
        <UploadPanel
          bucketId={bucket.id}
          disabled={archived}
          multipartPartSizeBytes={policy.multipartPartSizeBytes}
          multipartThresholdBytes={policy.multipartThresholdBytes}
        />
      </section>

      <Panel className="mt-5">
        <PanelHeader
          eyebrow="Objects"
          title={t("page.bucketObjects.browserTitle")}
          description={t("page.bucketObjects.browserPanelDescription")}
        />
        <BucketObjectBrowser
          bucketId={bucket.id}
          currentPrefix={prefix}
          crumbs={crumbs}
          disabled={archived}
          folders={listed.folders.map((folder) => ({
            ...folder,
            sizeBytes: folder.sizeBytes.toString(),
          }))}
          files={listed.files.map((file) => ({
            ...file,
            sizeBytes: file.sizeBytes.toString(),
            createdAt: file.createdAt.toISOString(),
            updatedAt: file.updatedAt.toISOString(),
          }))}
        />
      </Panel>
    </PageReveal>
  );
}
