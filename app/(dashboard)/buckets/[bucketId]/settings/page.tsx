import { Archive, ArrowLeft, HardDrive, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BucketActions } from "@/components/buckets/bucket-actions";
import { BucketAdvancedSettings } from "@/components/buckets/bucket-advanced-settings";
import { EmptyBucketButton } from "@/components/buckets/empty-bucket-button";
import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import { LinkButton } from "@/components/ui/link-button";
import { Panel, PanelHeader, StatTile } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { ObjectStatus, UserRole } from "@/generated/prisma/enums";
import { requirePageUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { formatBytes, formatDate } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";

function jsonStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

type PageProps = { params: Promise<{ bucketId: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { t } = await getTranslator();
  const { bucketId } = await params;
  const bucket = await db.bucket.findUnique({ where: { id: bucketId }, select: { name: true } });
  return {
    title: bucket
      ? t("page.bucketSettings.metadataTitleNamed", { name: bucket.name })
      : t("page.bucketSettings.metadataTitle"),
  };
}

export default async function BucketSettingsPage({ params }: PageProps) {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const { bucketId } = await params;

  const bucket = await db.bucket.findFirst({
    where: {
      id: bucketId,
      ...(user.role === UserRole.ADMIN ? {} : { ownerId: user.id }),
    },
    include: { owner: { select: { displayName: true, username: true } } },
  });
  if (!bucket) notFound();

  const [objectStats, shareCount, deletedCount] = await Promise.all([
    db.storageObject.aggregate({
      where: { bucketId: bucket.id, status: ObjectStatus.ACTIVE },
      _count: { _all: true },
      _sum: { sizeBytes: true },
    }),
    db.shareLink.count({
      where: { isActive: true, object: { bucketId: bucket.id } },
    }),
    db.storageObject.count({
      where: { bucketId: bucket.id, status: ObjectStatus.DELETED },
    }),
  ]);

  const usedBytes = objectStats._sum.sizeBytes ?? BigInt(0);

  return (
    <PageReveal>
      <div className="mb-4">
        <LinkButton href={`/buckets/${bucket.id}`} size="sm" variant="ghost">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t("page.bucketSettings.backToObjects")}
        </LinkButton>
      </div>

      <PageHeader
        eyebrow="page.bucketSettings.eyebrow"
        title={`${bucket.name}`}
        description="page.bucketSettings.description"
        actions={
          <BucketActions
            allowDelete
            bucketId={bucket.id}
            bucketName={bucket.name}
            status={bucket.status}
          />
        }
      />

      <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label={t("page.bucketSettings.statStatus")}
          value={bucket.status === "ACTIVE" ? t("status.active") : t("status.archived")}
        />
        <StatTile label={t("page.bucketSettings.statActiveObjects")} value={objectStats._count._all} />
        <StatTile label={t("page.bucketSettings.statUsedSpace")} value={formatBytes(usedBytes)} />
        <StatTile label={t("page.bucketSettings.statActiveShares")} value={shareCount} />
      </section>

      <section className="mt-5">
        <BucketAdvancedSettings
          bucketId={bucket.id}
          slug={bucket.slug}
          initial={{
            publicRead: bucket.publicRead,
            versioningEnabled: bucket.versioningEnabled,
            corsOrigins: jsonStringList(bucket.corsOrigins),
            refererAllowlist: jsonStringList(bucket.refererAllowlist),
            ipAllowlist: jsonStringList(bucket.ipAllowlist),
            trashRetentionDays: bucket.trashRetentionDays,
          }}
        />
      </section>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel>
          <PanelHeader eyebrow="General" title={t("page.bucketSettings.generalTitle")} />
          <div className="space-y-3 p-5">
            <InfoRow label={t("field.name")} value={bucket.name} />
            <InfoRow label={t("field.slug")} value={bucket.slug} mono />
            <InfoRow label={t("field.description")} value={bucket.description || "—"} />
            <InfoRow label={t("field.time")} value={formatDate(bucket.createdAt)} />
            <InfoRow
              label={t("page.bucketSettings.owner")}
              value={`${bucket.owner.displayName} (${bucket.owner.username})`}
            />
            <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
              <span className="text-sm text-muted">{t("field.status")}</span>
              <StatusChip
                label={bucket.status === "ACTIVE" ? t("status.enabled") : t("status.archived")}
                tone={bucket.status === "ACTIVE" ? "success" : "default"}
              />
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            eyebrow="Danger zone"
            title={t("page.bucketSettings.dangerTitle")}
            description={t("page.bucketSettings.dangerEmptyHint")}
          />
          <div className="space-y-4 p-5">
            <div className="rounded-lg border border-border p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-accent">
                  <HardDrive className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{t("page.bucketSettings.emptyTitle")}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    {t("page.bucketSettings.emptyDescription", {
                      active: objectStats._count._all,
                      deleted: deletedCount,
                    })}
                  </p>
                  <div className="mt-3">
                    <EmptyBucketButton
                      bucketId={bucket.id}
                      disabled={bucket.status !== "ACTIVE" || objectStats._count._all === 0}
                      objectCount={objectStats._count._all}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-border p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-default text-muted">
                  <Archive className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{t("page.bucketSettings.archiveTitle")}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    {t("page.bucketSettings.archiveDescription")}
                  </p>
                  <div className="mt-3">
                    <BucketActions bucketId={bucket.id} status={bucket.status} />
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-danger/20 bg-danger/5 p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-danger/10 text-danger">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-danger">{t("page.bucketSettings.deleteTitle")}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    {t("page.bucketSettings.deleteDescription")}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </PageReveal>
  );
}

function InfoRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3">
      <span className="text-sm text-muted">{label}</span>
      <span className={mono ? "font-mono text-sm tabular-nums" : "text-sm font-medium"}>
        {value}
      </span>
    </div>
  );
}
