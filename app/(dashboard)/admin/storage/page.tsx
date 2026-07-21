import {
  Boxes,
  Database,
  Files,
  HardDrive,
  Link2,
  Server,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { LifecyclePurgeButton } from "@/components/admin/lifecycle-purge-button";
import { StorageBackendForm } from "@/components/admin/storage-backend-form";
import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import {
  DataTable,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { Panel, PanelHeader, StatTile } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { ObjectStatus, UserStatus } from "@/generated/prisma/enums";
import { requirePageAdmin } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatBytes, formatDate } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";
import {
  describeStorageLocation,
  getStorageBackend,
  toPublicStorageBackend,
} from "@/lib/storage/backend-config";
import { getSystemPolicy } from "@/lib/system-policy";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.adminStorage.title") };
}

export default async function AdminStoragePage() {
  const { t } = await getTranslator();
  await requirePageAdmin();
  const [policy, storageBackend] = await Promise.all([getSystemPolicy(), getStorageBackend()]);
  const storageLocation = describeStorageLocation(storageBackend);
  const publicBackend = toPublicStorageBackend(storageBackend);

  const [
    users,
    bucketCount,
    objectStats,
    shareCount,
    activeUsers,
    recentObjects,
  ] = await Promise.all([
    db.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        username: true,
        displayName: true,
        role: true,
        status: true,
        storageQuotaBytes: true,
        lastLoginAt: true,
      },
    }),
    db.bucket.count(),
    db.storageObject.aggregate({
      where: { status: ObjectStatus.ACTIVE },
      _sum: { sizeBytes: true },
      _count: { _all: true },
    }),
    db.shareLink.count({ where: { isActive: true } }),
    db.user.count({ where: { status: UserStatus.ACTIVE } }),
    db.storageObject.findMany({
      where: { status: ObjectStatus.ACTIVE },
      include: {
        bucket: { select: { name: true, slug: true } },
        uploadedBy: { select: { displayName: true, username: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
  ]);

  const usages = await Promise.all(
    users.map(async (user) => {
      const usage = await db.storageObject.aggregate({
        where: { status: ObjectStatus.ACTIVE, bucket: { ownerId: user.id } },
        _sum: { sizeBytes: true },
        _count: { _all: true },
      });
      const used = usage._sum.sizeBytes ?? BigInt(0);
      const quota = user.storageQuotaBytes;
      const percent = Number(quota) > 0 ? Math.min(100, (Number(used) / Number(quota)) * 100) : 0;
      return {
        ...user,
        usedBytes: used,
        objectCount: usage._count._all,
        percent,
      };
    }),
  );

  const topUsers = [...usages].sort((a, b) => Number(b.usedBytes - a.usedBytes)).slice(0, 10);
  const totalUsed = objectStats._sum.sizeBytes ?? BigInt(0);
  const totalQuota = usages.reduce((sum, user) => sum + user.storageQuotaBytes, BigInt(0));
  const nearQuota = usages.filter((user) => user.percent >= 80).length;

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.adminStorage.eyebrow"
        title="page.adminStorage.title"
        description="page.adminStorage.description"
        actions={
          <LinkButton href="/admin/settings" variant="primary">
            {t("page.adminStorage.systemPolicy")}
          </LinkButton>
        }
      />

      <div className="mt-6">
        <StorageBackendForm initial={publicBackend} locationDetail={storageLocation.detail} />
      </div>

      <section className="mt-5 overflow-hidden rounded-3xl bg-gradient-to-br from-accent via-accent to-[oklch(0.45_0.16_255)] p-6 text-accent-foreground shadow-lg sm:p-8">
        <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-accent-foreground/80">
              Global capacity
            </p>
            <p className="mt-4 text-5xl font-bold tracking-tight sm:text-6xl">{formatBytes(totalUsed)}</p>
            <p className="mt-3 text-sm text-accent-foreground/75">
              {t("page.adminStorage.capacitySummary", {
                objects: objectStats._count._all,
                quota: formatBytes(totalQuota),
              })}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4 border-t border-white/20 pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <div>
              <p className="font-mono text-[0.66rem] uppercase tracking-[0.1em] text-accent-foreground/70">
                Storage backend
              </p>
              <p className="mt-2 text-sm font-semibold">{storageLocation.providerLabel}</p>
              <p className="mt-1 break-all font-mono text-[0.65rem] text-accent-foreground/75">
                {storageLocation.detail}
              </p>
            </div>
            <div>
              <p className="font-mono text-[0.66rem] uppercase tracking-[0.1em] text-accent-foreground/70">
                Upload cap
              </p>
              <p className="mt-2 text-xl font-bold">{formatBytes(policy.maxUploadBytes)}</p>
              <p className="mt-1 break-all font-mono text-[0.65rem] text-accent-foreground/75">
                local root: {env.storageRoot}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label={t("page.adminStorage.statActiveAccounts")}
          value={activeUsers}
          hint={t("page.adminStorage.statActiveAccountsHint", { total: users.length })}
        />
        <StatTile
          label={t("page.adminStorage.statBuckets")}
          value={bucketCount}
          hint={t("page.adminStorage.statBucketsHint")}
        />
        <StatTile
          label={t("page.adminStorage.statShares")}
          value={shareCount}
          hint={t("page.adminStorage.statSharesHint")}
        />
        <StatTile
          label={t("page.adminStorage.statQuotaAlert")}
          value={nearQuota}
          hint={t("page.adminStorage.statQuotaAlertHint")}
        />
      </section>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel>
          <PanelHeader
            eyebrow="Quota leaders"
            title={t("page.adminStorage.quotaTopTitle")}
            description={t("page.adminStorage.quotaTopDescription")}
            actions={
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <Users className="h-4 w-4" aria-hidden="true" />
              </span>
            }
          />
          {topUsers.length ? (
            <DataTable aria-label={t("page.adminStorage.quotaTableAria")} minWidthClassName="min-w-[640px]">
              <TableHeader>
                <TableColumn>{t("field.account")}</TableColumn>
                <TableColumn>{t("field.usage")}</TableColumn>
                <TableColumn>{t("field.quota")}</TableColumn>
                <TableColumn>{t("field.occupancy")}</TableColumn>
              </TableHeader>
              <TableBody>
                {topUsers.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div>
                        <p className="text-sm font-semibold">{user.displayName}</p>
                        <p className="mt-0.5 font-mono text-[0.65rem] uppercase tracking-wide text-muted">
                          {user.username}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs tabular-nums">{formatBytes(user.usedBytes)}</span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {t("page.adminUsers.objectCount", { count: user.objectCount })}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs tabular-nums">
                        {formatBytes(user.storageQuotaBytes)}
                      </span>
                    </TableCell>
                    <TableCell className="min-w-[9rem]">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <StatusChip
                            label={
                              user.status === "ACTIVE" ? t("status.enabled") : t("status.inactive")
                            }
                            tone={user.status === "ACTIVE" ? "success" : "danger"}
                          />
                          <span className="shrink-0 font-mono tabular-nums">
                            {user.percent.toFixed(0)}%
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-accent/10">
                          <div
                            className="h-full rounded-full bg-accent"
                            style={{ width: `${user.percent}%` }}
                          />
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </DataTable>
          ) : (
            <EmptyState
              icon={<HardDrive className="h-6 w-6" aria-hidden="true" />}
              title={t("page.adminStorage.noUsageTitle")}
              description={t("page.adminStorage.noUsageDescription")}
            />
          )}
        </Panel>

        <Panel>
          <PanelHeader
            eyebrow="Runtime"
            title={t("page.adminStorage.runtimeTitle")}
            description={t("page.adminStorage.runtimeDescription")}
            actions={
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <Server className="h-4 w-4" aria-hidden="true" />
              </span>
            }
          />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            <RuntimeTile icon={<Database className="h-4 w-4" />} label={t("page.adminStorage.runtimeDatabase")} value={env.dbName} />
            <RuntimeTile icon={<HardDrive className="h-4 w-4" />} label={t("page.adminStorage.runtimeStorageRoot")} value={env.storageRoot} mono />
            <RuntimeTile
              icon={<Files className="h-4 w-4" />}
              label={t("page.adminStorage.runtimeMaxObjects")}
              value={String(policy.maxObjectsPerBucket)}
            />
            <RuntimeTile
              icon={<Boxes className="h-4 w-4" />}
              label={t("page.adminStorage.runtimeMaxBuckets")}
              value={String(policy.maxBucketsPerUser)}
            />
            <RuntimeTile
              icon={<Link2 className="h-4 w-4" />}
              label={t("page.adminStorage.runtimeMaxShares")}
              value={String(policy.maxActiveSharesPerUser)}
            />
            <RuntimeTile
              icon={<Server className="h-4 w-4" />}
              label={t("page.adminStorage.runtimeSessionDays")}
              value={t("common.sessionDays", { days: env.sessionDays })}
            />
            <div className="sm:col-span-2">
              <LifecyclePurgeButton />
            </div>
          </div>
        </Panel>
      </div>

      <Panel className="mt-5">
        <PanelHeader
          eyebrow="Fresh uploads"
          title={t("page.adminStorage.recentObjectsTitle")}
          description={t("page.adminStorage.recentObjectsDescription", { count: recentObjects.length })}
        />
        {recentObjects.length ? (
          <DataTable aria-label={t("page.adminStorage.recentTableAria")} minWidthClassName="min-w-[860px]">
            <TableHeader>
              <TableColumn>{t("field.object")}</TableColumn>
              <TableColumn>{t("field.bucket")}</TableColumn>
              <TableColumn>{t("field.uploader")}</TableColumn>
              <TableColumn>{t("field.size")}</TableColumn>
              <TableColumn>{t("field.time")}</TableColumn>
            </TableHeader>
            <TableBody>
              {recentObjects.map((object) => (
                <TableRow key={object.id}>
                  <TableCell>
                    <p className="max-w-sm truncate text-sm font-semibold">{object.objectKey}</p>
                    <p className="mt-0.5 font-mono text-[0.65rem] uppercase tracking-wide text-muted">
                      {object.mimeType}
                    </p>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm text-muted">{object.bucket.name}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm">{object.uploadedBy.displayName}</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs tabular-nums">{formatBytes(object.sizeBytes)}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm text-muted">{formatDate(object.createdAt)}</span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </DataTable>
        ) : (
          <EmptyState
            icon={<Files className="h-6 w-6" aria-hidden="true" />}
            title={t("page.adminStorage.noObjectsTitle")}
            description={t("page.adminStorage.noObjectsDescription")}
          />
        )}
      </Panel>
    </PageReveal>
  );
}

function RuntimeTile({
  icon,
  label,
  value,
  mono = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border bg-white px-4 py-4">
      <div className="flex items-center gap-2 text-accent">
        {icon}
        <p className="text-xs font-semibold uppercase tracking-widest">{label}</p>
      </div>
      <p className={`mt-2 break-all text-sm font-semibold text-foreground ${mono ? "font-mono text-xs" : ""}`}>
        {value}
      </p>
    </div>
  );
}
