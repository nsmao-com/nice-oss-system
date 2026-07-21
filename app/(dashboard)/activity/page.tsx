import { Activity, Download, History } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { TablePagination } from "@/components/ui/table-pagination";
import { auditActionLabel, auditPrimaryText, auditResourceTypeLabel } from "@/lib/audit-labels";
import { UserRole } from "@/generated/prisma/enums";
import { requirePageUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { ownerScopedDownloadWhere } from "@/lib/download-log";
import { formatBytes, formatDate } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";
import {
  clampPage,
  paginationOffset,
  parsePage,
  parsePageSize,
} from "@/lib/pagination";

type PageProps = {
  searchParams: Promise<{
    page?: string;
    pageSize?: string;
    dpage?: string;
    dpageSize?: string;
  }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.activity.title") };
}

export default async function ActivityPage({ searchParams }: PageProps) {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const isAdmin = user.role === UserRole.ADMIN;
  const params = await searchParams;

  const auditPageSize = parsePageSize(params.pageSize, 20);
  const downloadPageSize = parsePageSize(params.dpageSize, 20);
  const auditRequested = parsePage(params.page);
  const downloadRequested = parsePage(params.dpage);

  const auditWhere = isAdmin ? {} : { actorUserId: user.id };
  const downloadWhere = ownerScopedDownloadWhere(user.id, isAdmin);

  const [auditTotal, downloadTotal] = await Promise.all([
    db.auditLog.count({ where: auditWhere }),
    db.downloadLog.count({ where: downloadWhere }),
  ]);

  const auditPage = clampPage(auditRequested, auditTotal, auditPageSize);
  const downloadPage = clampPage(downloadRequested, downloadTotal, downloadPageSize);

  const [audits, downloads] = await Promise.all([
    db.auditLog.findMany({
      where: auditWhere,
      include: { actor: { select: { displayName: true, username: true } } },
      orderBy: { createdAt: "desc" },
      skip: paginationOffset(auditPage, auditPageSize),
      take: auditPageSize,
    }),
    db.downloadLog.findMany({
      where: downloadWhere,
      include: {
        object: { select: { objectKey: true, originalName: true } },
        user: { select: { displayName: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: paginationOffset(downloadPage, downloadPageSize),
      take: downloadPageSize,
    }),
  ]);

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.activity.eyebrow"
        title="page.activity.title"
        description={isAdmin ? "page.activity.descriptionAdmin" : "page.activity.descriptionUser"}
      />

      <div className="mt-8 grid gap-5 xl:grid-cols-2">
        <Panel>
          <PanelHeader
            eyebrow="Audit"
            title={t("page.activity.auditLogTitle")}
            description={t("page.activity.auditTotal", { count: auditTotal })}
            actions={
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <History className="h-4 w-4" aria-hidden="true" />
              </span>
            }
          />
          {audits.length ? (
            <>
              <ul className="divide-y divide-border">
                {audits.map((item) => (
                  <li
                    className="px-5 py-4 transition-colors hover:bg-accent/[0.03] sm:px-6"
                    key={item.id.toString()}
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                        <Activity className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">
                              {auditPrimaryText(item.action, item.summary, t)}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <StatusChip
                                label={auditActionLabel(item.action, t)}
                                tone={
                                  item.action.includes("delete") || item.action.includes("purge")
                                    ? "warning"
                                    : item.action.includes("restore") || item.action.includes("create") || item.action.includes("upload")
                                      ? "accent"
                                      : "default"
                                }
                              />
                              <span className="rounded-md bg-default px-2 py-0.5 text-[0.68rem] text-muted">
                                {auditResourceTypeLabel(item.resourceType, t)}
                              </span>
                              {isAdmin && item.actor ? (
                                <span className="text-xs text-muted">
                                  {t("page.activity.actorLine", { name: item.actor.displayName })}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <time className="shrink-0 text-xs text-muted">
                            {formatDate(item.createdAt)}
                          </time>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <Suspense fallback={null}>
                <TablePagination
                  page={auditPage}
                  pageParam="page"
                  pageSize={auditPageSize}
                  pageSizeParam="pageSize"
                  total={auditTotal}
                />
              </Suspense>
            </>
          ) : (
            <EmptyState
              icon={<Activity className="h-6 w-6" aria-hidden="true" />}
              title={t("page.activity.noAuditTitle")}
              description={t("page.activity.noAuditDescription")}
            />
          )}
        </Panel>

        <Panel>
          <PanelHeader
            eyebrow="Downloads"
            title={t("page.activity.downloadStreamTitle")}
            description={t("page.activity.downloadTotal", { count: downloadTotal })}
            actions={
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <Download className="h-4 w-4" aria-hidden="true" />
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
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                        <Download className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {item.object?.objectKey || item.object?.originalName || t("page.activity.unknownObject")}
                          </p>
                          <time className="shrink-0 text-xs text-muted">
                            {formatDate(item.createdAt)}
                          </time>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <StatusChip
                            label={
                              item.downloadType === "SHARED"
                                ? t("page.activity.downloadTypeShared")
                                : t("page.activity.downloadTypeAuth")
                            }
                            tone={item.downloadType === "SHARED" ? "warning" : "accent"}
                          />
                          <span className="text-xs text-muted">
                            {item.result} · {formatBytes(item.bytesServed)}
                            {item.user ? ` · ${item.user.displayName}` : ""}
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <Suspense fallback={null}>
                <TablePagination
                  page={downloadPage}
                  pageParam="dpage"
                  pageSize={downloadPageSize}
                  pageSizeParam="dpageSize"
                  total={downloadTotal}
                />
              </Suspense>
            </>
          ) : (
            <EmptyState
              icon={<Download className="h-6 w-6" aria-hidden="true" />}
              title={t("page.activity.noDownloadTitle")}
              description={t("page.activity.noDownloadDescription")}
            />
          )}
        </Panel>
      </div>
    </PageReveal>
  );
}
