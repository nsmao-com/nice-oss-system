import {
  ArrowUpRight,
  Boxes,
  Download,
  FileArchive,
  Files,
  HardDrive,
  Link2,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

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
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { ObjectStatus, UserRole, UserStatus } from "@/generated/prisma/enums";
import { requirePageUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { ownerScopedDownloadWhere } from "@/lib/download-log";
import { formatBytes, formatDate } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function startOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("nav.overview") };
}

export default async function DashboardPage() {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const isAdmin = user.role === UserRole.ADMIN;
  const bucketWhere = isAdmin ? {} : { ownerId: user.id };
  const objectWhere = {
    status: ObjectStatus.ACTIVE,
    ...(isAdmin ? {} : { bucket: { ownerId: user.id } }),
  };
  const shareWhere = {
    isActive: true,
    ...(isAdmin
      ? {}
      : {
          OR: [
            { object: { bucket: { ownerId: user.id } } },
            { bucket: { ownerId: user.id } },
          ],
        }),
  };

  const now = new Date();
  const since30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const weekStart = startOfDay(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000));

  const [
    bucketCount,
    objectStats,
    activeShares,
    recentObjects,
    recentDownloads,
    activeUsers,
    denied30d,
    weekUploads,
    recentShares,
    topBuckets,
  ] = await Promise.all([
    db.bucket.count({ where: bucketWhere }),
    db.storageObject.aggregate({
      where: objectWhere,
      _count: { _all: true },
      _sum: { sizeBytes: true },
    }),
    db.shareLink.count({ where: shareWhere }),
    db.storageObject.findMany({
      where: objectWhere,
      include: { bucket: { select: { name: true, slug: true } } },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
    db.downloadLog.count({
      where: {
        createdAt: { gte: since30d },
        ...ownerScopedDownloadWhere(user.id, isAdmin),
      },
    }),
    isAdmin
      ? db.user.count({ where: { status: UserStatus.ACTIVE } })
      : Promise.resolve(1),
    db.downloadLog.count({
      where: {
        createdAt: { gte: since30d },
        result: "DENIED",
        ...ownerScopedDownloadWhere(user.id, isAdmin),
      },
    }),
    db.storageObject.findMany({
      where: {
        ...objectWhere,
        createdAt: { gte: weekStart },
      },
      select: { createdAt: true, sizeBytes: true },
      orderBy: { createdAt: "asc" },
      take: 500,
    }),
    db.shareLink.findMany({
      where: shareWhere,
      include: {
        object: {
          select: {
            objectKey: true,
            sizeBytes: true,
            originalName: true,
            bucket: { select: { name: true } },
          },
        },
        bucket: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 4,
    }),
    db.bucket.findMany({
      where: bucketWhere,
      orderBy: { createdAt: "desc" },
      take: 4,
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
      },
    }),
  ]);

  const usedBytes = objectStats._sum.sizeBytes ?? BigInt(0);
  const usagePercent = Number(user.storageQuotaBytes)
    ? Math.min(100, (Number(usedBytes) / Number(user.storageQuotaBytes)) * 100)
    : 0;
  const successRate =
    recentDownloads > 0
      ? Math.max(0, Math.min(100, ((recentDownloads - denied30d) / recentDownloads) * 100))
      : 100;

  const dayBuckets = WEEKDAYS.map((label, index) => {
    const day = new Date(weekStart.getTime() + index * 24 * 60 * 60 * 1000);
    const next = new Date(day.getTime() + 24 * 60 * 60 * 1000);
    const count = weekUploads.filter(
      (item) => item.createdAt >= day && item.createdAt < next,
    ).length;
    return { label, count };
  });
  const maxDay = Math.max(...dayBuckets.map((item) => item.count), 1);
  const weekTotal = dayBuckets.reduce((sum, item) => sum + item.count, 0);
  const lastCount = dayBuckets[dayBuckets.length - 1]?.count ?? 0;
  const prevCount = dayBuckets[dayBuckets.length - 2]?.count ?? 0;
  const growth =
    prevCount === 0 ? (lastCount > 0 ? 100 : 0) : ((lastCount - prevCount) / prevCount) * 100;

  const bucketUsages = await Promise.all(
    topBuckets.map(async (bucket) => {
      const usage = await db.storageObject.aggregate({
        where: { bucketId: bucket.id, status: ObjectStatus.ACTIVE },
        _count: { _all: true },
        _sum: { sizeBytes: true },
      });
      return {
        ...bucket,
        objectCount: usage._count._all,
        sizeBytes: usage._sum.sizeBytes ?? BigInt(0),
      };
    }),
  );
  const maxBucketObjects = Math.max(...bucketUsages.map((item) => item.objectCount), 1);

  return (
    <PageReveal>
      {/* Top row: Throughput + On-time delivery */}
      <div className="grid gap-4 xl:grid-cols-[1.45fr_1fr]">
        <section className="soft-hover rounded-[1.85rem] border border-white bg-white p-5 shadow-[0_1px_2px_rgba(28,36,48,0.03),0_14px_34px_rgba(28,36,48,0.05)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eef1f6] text-[#2a3340]">
                <Download className="h-4 w-4" aria-hidden="true" />
              </span>
              <h1 className="text-[1.85rem] font-bold tracking-tight text-foreground">
                Throughput
              </h1>
            </div>
            <span className="rounded-full bg-[#eef1f6] px-3 py-1.5 text-xs font-semibold text-muted">
              this week
            </span>
          </div>

          <div className="mt-4">
            <div className="inline-flex items-center rounded-full border border-[#e7ebf1] bg-[#fbfcfe] px-3 py-1.5 text-xs font-semibold text-muted">
              Production line · uploads
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-end">
            <div>
              <div className="relative h-40">
                <div className="pointer-events-none absolute inset-x-0 bottom-6 top-0 flex flex-col justify-between">
                  {[0, 1, 2].map((line) => (
                    <div key={line} className="border-t border-dashed border-[#eef1f6]" />
                  ))}
                </div>
                <div className="absolute inset-x-0 bottom-0 top-0 flex items-end gap-2 sm:gap-3">
                  {dayBuckets.map((day, index) => {
                    const height =
                      day.count <= 0 ? 8 : Math.max(14, Math.round((day.count / maxDay) * 100));
                    const highlight = index === dayBuckets.length - 1 || day.count === maxDay;
                    return (
                      <div
                        key={day.label}
                        className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                      >
                        <span className="pointer-events-none absolute inset-x-1/2 top-0 bottom-6 w-px -translate-x-1/2 bg-accent/0 transition group-hover:bg-accent/70" />
                        <span className="pointer-events-none absolute inset-x-0 top-0 bottom-6 rounded-xl bg-accent/0 transition group-hover:bg-accent/[0.05]" />
                        {highlight && day.count > 0 ? (
                          <span className="relative z-10 rounded-full bg-[#2a3340] px-2 py-0.5 text-[0.62rem] font-semibold text-white">
                            {day.count} pcs
                          </span>
                        ) : (
                          <span className="relative z-10 h-4 opacity-0 transition group-hover:opacity-100">
                            <span className="rounded-full bg-[#2a3340] px-2 py-0.5 text-[0.62rem] font-semibold text-white">
                              {day.count}
                            </span>
                          </span>
                        )}
                        <div
                          className={cn(
                            "relative z-10 w-full origin-bottom rounded-t-xl transition-all duration-300",
                            highlight
                              ? "bg-[#2a3340]"
                              : "bg-[#d9dee7] group-hover:bg-[#b7bfcc]",
                          )}
                          style={{ height: `${height}%` }}
                          title={`${day.label}: ${day.count} uploads`}
                        />
                        <span className="relative z-10 text-[0.68rem] font-medium text-muted transition group-hover:text-foreground">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-6 flex items-end gap-3">
                <p
                  className={cn(
                    "text-3xl font-bold tracking-tight",
                    growth >= 0 ? "text-[#2f7a49]" : "text-danger",
                  )}
                >
                  {growth >= 0 ? "+" : ""}
                  {growth.toFixed(1)}%
                </p>
                <p className="pb-1 text-sm text-muted">
                  upload volume growth · {weekTotal} files this week
                </p>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-[1.6rem] bg-[linear-gradient(160deg,#1f8f63_0%,#176b4b_48%,#0f4d36_100%)] p-5 text-white shadow-[0_18px_40px_rgba(23,107,75,0.28)]">
              <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10" />
              <div className="absolute -bottom-8 left-8 h-28 w-28 rounded-full bg-lime-300/15" />
              <p className="relative text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-white/75">
                Capacity block
              </p>
              <p className="relative mt-4 text-4xl font-bold tracking-tight">
                {formatBytes(usedBytes)}
              </p>
              <p className="relative mt-2 text-sm text-white/80">
                {objectStats._count._all} objects across {bucketCount} buckets
              </p>
              <div className="relative mt-6 grid grid-cols-2 gap-3 border-t border-white/15 pt-4">
                <div>
                  <p className="text-[0.68rem] text-white/70">Shares</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{activeShares}</p>
                </div>
                <div>
                  <p className="text-[0.68rem] text-white/70">Downloads</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">{recentDownloads}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="soft-hover rounded-[1.85rem] border border-white bg-white p-5 shadow-[0_1px_2px_rgba(28,36,48,0.03),0_14px_34px_rgba(28,36,48,0.05)] sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[1.35rem] font-bold tracking-tight">On-time delivery</h2>
            <LinkButton href="/shares" size="sm" variant="ghost">
              View All
            </LinkButton>
          </div>

          <div className="relative mt-5 space-y-4 before:absolute before:bottom-3 before:left-[0.55rem] before:top-3 before:w-px before:bg-[#e4e8ef]">
            {(recentShares.length
              ? recentShares
              : [
                  {
                    id: "placeholder-1",
                    label: "Create your first public link",
                    createdAt: now,
                    prefix: null,
                    bucket: null,
                    object: {
                      objectKey: "No share yet",
                      sizeBytes: BigInt(0),
                      bucket: { name: "—" },
                    },
                  },
                ]
            ).map((share, index) => {
              const tones = ["accent", "success", "warning", "default"] as const;
              const tone = tones[index % tones.length];
              return (
                <div key={share.id} className="relative grid grid-cols-[1.1rem_1fr] gap-3">
                  <span className="relative z-10 mt-2 h-2.5 w-2.5 rounded-full bg-[#2a3340] ring-4 ring-white" />
                  <div className="soft-hover rounded-[1.25rem] border border-[#eef1f6] bg-[#fbfcfe] px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {share.label ||
                            share.object?.objectKey ||
                            share.prefix ||
                            t("page.home.directoryShare")}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-muted">
                          {(share.object?.bucket.name ?? share.bucket?.name ?? "—") +
                            " · " +
                            formatBytes(share.object?.sizeBytes ?? BigInt(0))}
                        </p>
                      </div>
                      <span className="shrink-0 text-[0.7rem] font-medium text-muted">
                        {formatDate(share.createdAt, true)}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <StatusChip
                        label={tone === "accent" ? "Dispatch" : tone === "success" ? "Live" : "Share"}
                        tone={tone}
                      />
                      <span className="rounded-full bg-white px-2.5 py-1 text-[0.7rem] font-semibold text-muted shadow-sm">
                        {formatBytes(share.object?.sizeBytes ?? BigInt(0))}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom row: Worker capacity / Quality / Total revenue */}
      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_0.85fr_1.15fr]">
        <section className="soft-hover rounded-[1.85rem] border border-white bg-white p-5 shadow-[0_1px_2px_rgba(28,36,48,0.03),0_14px_34px_rgba(28,36,48,0.05)]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold tracking-tight">Worker capacity</h2>
            <LinkButton href="/buckets" size="sm" variant="ghost">
              View All
            </LinkButton>
          </div>

          <div className="mt-4 space-y-3">
            {bucketUsages.length ? (
              bucketUsages.map((bucket) => {
                const percent = Math.round((bucket.objectCount / maxBucketObjects) * 100);
                return (
                  <div
                    key={bucket.id}
                    className="soft-hover rounded-[1.2rem] border border-[#eef1f6] bg-[#fbfcfe] px-3.5 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-[#2a3340] shadow-sm">
                        <Boxes className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold" title={bucket.name}>
                            {bucket.name}
                          </p>
                          <p className="text-xs font-semibold tabular-nums text-muted" title={t("page.home.relativeUsage")}>
                            {percent}%
                          </p>
                        </div>
                        <p className="mt-0.5 text-xs text-muted">
                          Objects: {bucket.objectCount} · {formatBytes(bucket.sizeBytes)}
                        </p>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e7ebf1]">
                          <div
                            className="h-full rounded-full bg-[#2a3340] transition-all duration-500"
                            style={{ width: `${Math.max(percent, 6)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="rounded-[1.2rem] border border-dashed border-[#e4e8ef] px-4 py-8 text-center text-sm text-muted">
                {t("page.home.noBucketsYet")}
              </div>
            )}
          </div>
        </section>

        <section className="soft-hover rounded-[1.85rem] bg-[#e8f3eb] p-5 shadow-[0_1px_2px_rgba(28,36,48,0.03),0_14px_34px_rgba(28,36,48,0.05)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight">Quality</h2>
              <p className="mt-1 text-xs text-muted">Low defect rate · download health</p>
            </div>
            <span className="rounded-full bg-white/80 px-2.5 py-1 text-[0.65rem] font-bold uppercase tracking-wider text-[#2f7a49]">
              High
            </span>
          </div>

          <p className="mt-6 text-4xl font-bold tracking-tight text-[#2f7a49] tabular-nums">
            {(100 - successRate).toFixed(2)}%
          </p>
          <p className="mt-1 text-xs text-muted">defect rate (denied / total)</p>

          <div className="mt-6 flex h-16 items-end gap-1.5">
            {dayBuckets.map((day) => {
              const height = Math.max(10, Math.round((day.count / maxDay) * 100));
              return (
                <div
                  key={`quality-${day.label}`}
                  className="flex-1 rounded-t-md bg-[#9ec7aa]/80"
                  style={{ height: `${height}%` }}
                  title={`${day.label}: ${day.count}`}
                />
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-[0.65rem] font-medium text-muted">
            {dayBuckets.map((day) => (
              <span key={`ql-${day.label}`}>{day.label}</span>
            ))}
          </div>
        </section>

        <section className="soft-hover rounded-[1.85rem] bg-gradient-to-br from-[#ff8f33] via-[#ff7a1a] to-[#ef6500] p-5 text-white shadow-[0_18px_42px_rgba(239,101,0,0.28)] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-white/80">
                Total revenue
              </p>
              <h2 className="mt-1 text-lg font-bold tracking-tight">Total capacity</h2>
            </div>
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              BYTES
            </span>
          </div>

          <p className="mt-8 text-[2.6rem] font-bold leading-none tracking-tight sm:text-5xl">
            {formatBytes(usedBytes)}
          </p>
          <p className="mt-3 text-sm text-white/85">
            {growth >= 0 ? "+" : ""}
            {growth.toFixed(1)}% storage growth rate
          </p>

          <div className="mt-8 flex h-14 items-end gap-1">
            {dayBuckets.map((day) => {
              const height = Math.max(12, Math.round((day.count / maxDay) * 100));
              return (
                <div
                  key={`rev-${day.label}`}
                  className="flex-1 rounded-full bg-white/25"
                  style={{ height: `${height}%` }}
                  title={`${day.label}: ${day.count}`}
                />
              );
            })}
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/15 pt-4">
            <div>
              <p className="text-[0.68rem] text-white/70">Buckets</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{bucketCount}</p>
            </div>
            <div>
              <p className="text-[0.68rem] text-white/70">Objects</p>
              <p className="mt-1 text-lg font-bold tabular-nums">{objectStats._count._all}</p>
            </div>
            <div>
              <p className="text-[0.68rem] text-white/70">{isAdmin ? "Users" : "Quota"}</p>
              <p className="mt-1 text-lg font-bold tabular-nums">
                {isAdmin ? activeUsers : `${usagePercent.toFixed(0)}%`}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Quick actions strip */}
      <section className="mt-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { href: "/buckets", icon: Boxes, title: t("nav.buckets"), desc: t("page.home.quickBucketsDesc") },
            { href: "/objects", icon: Files, title: t("nav.objects"), desc: t("page.home.quickObjectsDesc") },
            { href: "/shares", icon: Link2, title: t("nav.shares"), desc: t("page.home.quickSharesDesc") },
            { href: "/account", icon: Settings, title: t("nav.account"), desc: t("page.home.quickAccountDesc") },
            ...(isAdmin
              ? [
                  { href: "/admin/storage", icon: HardDrive, title: t("nav.adminStorage"), desc: t("page.home.quickStorageDesc") },
                  { href: "/admin/settings", icon: Settings, title: t("nav.adminSettings"), desc: t("page.home.quickPolicyDesc") },
                  { href: "/admin/users", icon: Users, title: t("nav.adminUsers"), desc: t("page.home.quickUsersDesc") },
                  { href: "/admin/audit", icon: ShieldCheck, title: t("nav.adminAudit"), desc: t("page.home.quickAuditDesc") },
                ]
              : []),
          ].map(({ href, icon: Icon, title, desc }) => (
            <Link
              key={href}
              href={href}
              className="soft-hover group flex min-h-[5.25rem] items-center gap-3.5 rounded-[1.35rem] border border-[#eef1f6] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(28,36,48,0.03),0_8px_20px_rgba(28,36,48,0.04)] transition hover:border-[#e2e7ef] hover:shadow-[0_10px_28px_rgba(28,36,48,0.08)]"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eef2f7] text-[#5b6575] transition group-hover:bg-[#e7ecf3] group-hover:text-[#2a3340]">
                <Icon className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.95rem] font-semibold tracking-tight text-[#2a3340]">
                  {title}
                </span>
                <span className="mt-0.5 block truncate text-[0.78rem] leading-5 text-muted">{desc}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <Panel className="mt-4">
        <PanelHeader
          eyebrow="page.home.recentEyebrow"
          title={t("page.home.recentUploads")}
          actions={
            <LinkButton href="/objects" size="sm" variant="secondary">
              {t("page.home.viewAll")}
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </LinkButton>
          }
        />

        {recentObjects.length ? (
          <DataTable aria-label={t("page.home.recentTableAria")} minWidthClassName="min-w-[720px]">
            <TableHeader>
              <TableColumn id="object" isRowHeader>
                {t("field.object")}
              </TableColumn>
              <TableColumn id="bucket">{t("field.bucket")}</TableColumn>
              <TableColumn id="size">{t("field.size")}</TableColumn>
              <TableColumn id="created">{t("object.action.uploadedAt")}</TableColumn>
              <TableColumn id="actions">{t("action.operations")}</TableColumn>
            </TableHeader>
            <TableBody>
              {recentObjects.map((object) => (
                <TableRow key={object.id} id={object.id}>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-3 py-1">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#eef1f6] text-[#2a3340]">
                        <FileArchive className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block max-w-sm truncate text-sm font-semibold">
                          {object.objectKey}
                        </span>
                        <span className="mt-0.5 block font-mono text-[0.65rem] uppercase tracking-wide text-muted tabular-nums">
                          {object.mimeType}
                        </span>
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm text-muted">{object.bucket.name}</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs tabular-nums">
                      {formatBytes(object.sizeBytes)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm text-muted">{formatDate(object.createdAt)}</span>
                  </TableCell>
                  <TableCell>
                    <LinkButton href={`/buckets/${object.bucketId}`} size="sm" variant="secondary">
                      {t("action.open")}
                    </LinkButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </DataTable>
        ) : (
          <EmptyState
            icon={<HardDrive className="h-6 w-6" aria-hidden="true" />}
            title={t("page.home.noObjectsTitle")}
            description={t("page.home.noObjectsDescription")}
            action={
              <LinkButton href="/buckets" variant="primary">
                {t("page.home.createBucket")}
              </LinkButton>
            }
          />
        )}
      </Panel>
    </PageReveal>
  );
}
