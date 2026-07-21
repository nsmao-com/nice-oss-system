import {
  Activity,
  AlertTriangle,
  Download,
  Globe2,
  Link2,
  ShieldAlert,
} from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { PageReveal, StaggerItem } from "@/components/motion/page-reveal";
import { DownloadsTrendChart } from "@/components/downloads/trend-chart";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeader, StatTile } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { TablePagination } from "@/components/ui/table-pagination";
import { UserRole } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { requirePageUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import {
  buildLastNDays,
  dayKey,
  ownerScopedDownloadWhere,
} from "@/lib/download-log";
import { formatBytes, formatDate } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";
import {
  clampPage,
  paginationOffset,
  parsePage,
  parsePageSize,
} from "@/lib/pagination";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.downloads.title") };
}

type PageProps = {
  searchParams: Promise<{ page?: string; pageSize?: string }>;
};

export default async function DownloadsPage({ searchParams }: PageProps) {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const isAdmin = user.role === UserRole.ADMIN;
  const params = await searchParams;
  const pageSize = parsePageSize(params.pageSize, 20);
  const requestedPage = parsePage(params.page);
  const now = new Date();
  const since30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const scope = ownerScopedDownloadWhere(user.id, isAdmin);

  const base30d: Prisma.DownloadLogWhereInput = {
    createdAt: { gte: since30d },
    ...scope,
  };

  const [
    total30d,
    shared30d,
    denied30d,
    authenticated30d,
    servedBytesAgg,
    recent24h,
    trendLogs,
    servedForTop,
    deniedRecent,
    streamTotal,
  ] = await Promise.all([
    db.downloadLog.count({ where: base30d }),
    db.downloadLog.count({
      where: { ...base30d, downloadType: "SHARED" },
    }),
    db.downloadLog.count({
      where: { ...base30d, result: "DENIED" },
    }),
    db.downloadLog.count({
      where: { ...base30d, downloadType: "AUTHENTICATED" },
    }),
    db.downloadLog.aggregate({
      where: { ...base30d, result: "SERVED" },
      _sum: { bytesServed: true },
    }),
    db.downloadLog.count({
      where: {
        createdAt: { gte: since24h },
        ...scope,
      },
    }),
    db.downloadLog.findMany({
      where: base30d,
      select: {
        createdAt: true,
        result: true,
        downloadType: true,
        bytesServed: true,
      },
      orderBy: { createdAt: "asc" },
      take: 20000,
    }),
    // Use findMany instead of groupBy so owner-scoped relation filters stay reliable.
    db.downloadLog.findMany({
      where: {
        ...base30d,
        result: "SERVED",
        objectId: { not: null },
      },
      select: {
        objectId: true,
        bytesServed: true,
      },
      take: 20000,
    }),
    db.downloadLog.findMany({
      where: {
        result: "DENIED",
        ...scope,
      },
      include: {
        object: { select: { objectKey: true, originalName: true } },
        shareLink: { select: { label: true, id: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
    db.downloadLog.count({ where: scope }),
  ]);

  const page = clampPage(requestedPage, streamTotal, pageSize);
  const downloads = await db.downloadLog.findMany({
    where: scope,
    include: {
      object: {
        select: {
          objectKey: true,
          originalName: true,
          bucket: { select: { name: true } },
        },
      },
      user: { select: { displayName: true } },
      shareLink: { select: { label: true } },
    },
    orderBy: { createdAt: "desc" },
    skip: paginationOffset(page, pageSize),
    take: pageSize,
  });

  const servedBytes = servedBytesAgg._sum.bytesServed ?? BigInt(0);
  const successRate =
    total30d > 0
      ? Math.max(0, Math.min(100, ((total30d - denied30d) / total30d) * 100))
      : 100;

  const days = buildLastNDays(14, now);
  const dayMap = new Map(
    days.map((day) => [
      day.key,
      { total: 0, denied: 0, shared: 0, bytes: BigInt(0) },
    ]),
  );
  for (const item of trendLogs) {
    const key = dayKey(item.createdAt);
    const bucket = dayMap.get(key);
    if (!bucket) continue;
    bucket.total += 1;
    if (item.result === "DENIED") bucket.denied += 1;
    if (item.downloadType === "SHARED") bucket.shared += 1;
    if (item.result === "SERVED") bucket.bytes += item.bytesServed;
  }
  const trend = days.map((day) => ({
    ...day,
    ...(dayMap.get(day.key) ?? { total: 0, denied: 0, shared: 0, bytes: BigInt(0) }),
  }));
  const chartDays = trend.map((day) => ({
    key: day.key,
    label: day.label,
    total: day.total,
    denied: day.denied,
    shared: day.shared,
    bytes: day.bytes.toString(),
  }));

  const objectHits = new Map<string, { count: number; bytes: bigint }>();
  for (const item of servedForTop) {
    if (!item.objectId) continue;
    const current = objectHits.get(item.objectId) ?? { count: 0, bytes: BigInt(0) };
    current.count += 1;
    current.bytes += item.bytesServed;
    objectHits.set(item.objectId, current);
  }
  const topObjectEntries = Array.from(objectHits.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8);

  const objectIds = topObjectEntries.map(([id]) => id);
  const objectMap = objectIds.length
    ? new Map(
        (
          await db.storageObject.findMany({
            where: { id: { in: objectIds } },
            select: {
              id: true,
              objectKey: true,
              originalName: true,
              bucket: { select: { name: true } },
            },
          })
        ).map((item) => [item.id, item]),
      )
    : new Map();

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.downloads.eyebrow"
        title="page.downloads.title"
        description="page.downloads.description"
      />

      <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StaggerItem>
          <StatTile
            label={t("page.downloads.stat30dRequests")}
            value={total30d}
            hint={t("page.downloads.stat30dRequestsHint")}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label={t("page.downloads.statShared")}
            value={shared30d}
            hint={t("page.downloads.statSharedHint", { count: authenticated30d })}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label={t("page.downloads.statDenied")}
            value={denied30d}
            hint={t("page.downloads.statDeniedHint", { rate: successRate.toFixed(1) })}
          />
        </StaggerItem>
        <StaggerItem>
          <StatTile
            label={t("page.downloads.statTransferred")}
            value={formatBytes(servedBytes)}
            hint={t("page.downloads.statTransferredHint")}
          />
        </StaggerItem>
      </section>

      <section className="mt-5 grid gap-4 lg:grid-cols-3">
        <StaggerItem className="lg:col-span-1">
          <div className="h-full rounded-3xl border border-border bg-white p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
                <Activity className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-accent">
                  {t("page.downloads.last24h")}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{recent24h}</p>
                <p className="text-xs text-muted">{t("page.downloads.last24hHint")}</p>
              </div>
            </div>
          </div>
        </StaggerItem>
        <StaggerItem className="lg:col-span-2">
          <div className="h-full rounded-3xl border border-border bg-white p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-warning/15 text-warning-foreground">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">{t("page.downloads.securityTitle")}</p>
                <p className="mt-1 text-sm leading-6 text-muted">
                  {t("page.downloads.securityDescription", {
                    sharePct: total30d ? Math.round((shared30d / total30d) * 100) : 0,
                    deniedPct: total30d ? Math.round((denied30d / total30d) * 100) : 0,
                  })}
                </p>
              </div>
            </div>
          </div>
        </StaggerItem>
      </section>

      <StaggerItem className="mt-5 block">
        <Panel>
          <PanelHeader
            eyebrow="14-day trend"
            title={t("page.downloads.trendTitle")}
            description={t("page.downloads.trendDescription")}
          />
          <DownloadsTrendChart days={chartDays} />
        </Panel>
      </StaggerItem>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <StaggerItem>
          <Panel>
            <PanelHeader
              eyebrow="Hot objects"
              title={t("page.downloads.hotTitle")}
              description={t("page.downloads.hotDescription")}
              actions={
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <Globe2 className="h-4 w-4" aria-hidden="true" />
                </span>
              }
            />
            {topObjectEntries.length ? (
              <ul className="divide-y divide-border">
                {topObjectEntries.map(([objectId, stats], index) => {
                  const object = objectMap.get(objectId);
                  return (
                    <li className="flex items-center gap-4 px-5 py-4 sm:px-6" key={objectId}>
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-bold text-accent-foreground">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {object?.objectKey || object?.originalName || t("field.deletedObject")}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {object?.bucket.name || "—"} · {formatBytes(stats.bytes)}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums">{stats.count}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={<Download className="h-6 w-6" aria-hidden="true" />}
                title={t("page.downloads.noDataTitle")}
                description={t("page.downloads.noDataDescription")}
              />
            )}
          </Panel>
        </StaggerItem>

        <StaggerItem>
          <Panel>
            <PanelHeader
              eyebrow="Denied access"
              title={t("page.downloads.deniedTitle")}
              description={t("page.downloads.deniedDescription")}
              actions={
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-danger/10 text-danger">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                </span>
              }
            />
            {deniedRecent.length ? (
              <ul className="divide-y divide-border">
                {deniedRecent.map((item) => (
                  <li className="px-5 py-4 sm:px-6" key={item.id.toString()}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {item.object?.objectKey || item.object?.originalName || t("field.unknownObject")}
                        </p>
                        <p className="mt-1 text-xs text-muted">
                          {item.ipAddress || t("field.unknownIp")}
                          {item.shareLink?.label ? ` · ${item.shareLink.label}` : ""}
                        </p>
                      </div>
                      <time className="shrink-0 text-xs text-muted">{formatDate(item.createdAt)}</time>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
                title={t("page.downloads.noDeniedTitle")}
                description={t("page.downloads.noDeniedDescription")}
              />
            )}
          </Panel>
        </StaggerItem>
      </div>

      <StaggerItem className="mt-5 block">
        <Panel>
          <PanelHeader
            eyebrow="Download stream"
            title={t("page.downloads.recentTitle")}
            description={t("page.downloads.recentDescription", { total: streamTotal })}
            actions={
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <Link2 className="h-4 w-4" aria-hidden="true" />
              </span>
            }
          />
          {downloads.length ? (
            <>
              <ul className="divide-y divide-border">
                {downloads.map((item) => (
                  <li
                    className="px-5 py-4 transition-colors hover:bg-accent/[0.03] sm:px-6"
                    key={item.id.toString()}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={cn(
                          "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                          item.result === "SERVED"
                            ? "bg-accent/10 text-accent"
                            : "bg-danger/10 text-danger",
                        )}
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {item.object?.objectKey || item.object?.originalName || t("field.unknownObject")}
                            </p>
                            <p className="mt-0.5 text-xs text-muted">
                              {item.object?.bucket.name || "—"}
                              {item.shareLink?.label ? ` · ${item.shareLink.label}` : ""}
                            </p>
                          </div>
                          <time className="shrink-0 text-xs text-muted">
                            {formatDate(item.createdAt)}
                          </time>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <StatusChip
                            label={
                              item.downloadType === "SHARED"
                                ? t("download.type.shared")
                                : t("download.type.authenticated")
                            }
                            tone={item.downloadType === "SHARED" ? "warning" : "accent"}
                          />
                          <StatusChip
                            label={
                              item.result === "SERVED" ? t("status.success") : t("status.denied")
                            }
                            tone={item.result === "SERVED" ? "success" : "danger"}
                          />
                          <span className="text-xs text-muted">
                            {formatBytes(item.bytesServed)}
                            {item.user ? ` · ${item.user.displayName}` : ""}
                            {item.ipAddress ? ` · ${item.ipAddress}` : ""}
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <Suspense fallback={null}>
                <TablePagination page={page} pageSize={pageSize} total={streamTotal} />
              </Suspense>
            </>
          ) : (
            <EmptyState
              icon={<Download className="h-6 w-6" aria-hidden="true" />}
              title={t("page.downloads.noRecentTitle")}
              description={t("page.downloads.noRecentDescription")}
            />
          )}
        </Panel>
      </StaggerItem>
    </PageReveal>
  );
}
