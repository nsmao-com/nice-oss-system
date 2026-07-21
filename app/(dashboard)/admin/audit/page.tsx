import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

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
import { Panel, PanelHeader } from "@/components/ui/panel";
import { TablePagination } from "@/components/ui/table-pagination";
import { auditActionLabel, auditPrimaryText, auditResourceTypeLabel } from "@/lib/audit-labels";
import { requirePageAdmin } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";
import {
  clampPage,
  paginationOffset,
  parsePage,
  parsePageSize,
} from "@/lib/pagination";

type PageProps = {
  searchParams: Promise<{ page?: string; pageSize?: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.adminAudit.title") };
}

export default async function AdminAuditPage({ searchParams }: PageProps) {
  const { t } = await getTranslator();
  await requirePageAdmin();
  const params = await searchParams;
  const pageSize = parsePageSize(params.pageSize);
  const requestedPage = parsePage(params.page);

  const total = await db.auditLog.count();
  const page = clampPage(requestedPage, total, pageSize);

  const logs = await db.auditLog.findMany({
    include: { actor: { select: { displayName: true, username: true } } },
    orderBy: { createdAt: "desc" },
    skip: paginationOffset(page, pageSize),
    take: pageSize,
  });

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.adminAudit.eyebrow"
        title="page.adminAudit.title"
        description="page.adminAudit.description"
      />

      <Panel className="mt-8">
        <PanelHeader
          eyebrow="Audit stream"
          title={t("page.adminAudit.logTitle")}
          description={t("page.adminAudit.total", { count: total })}
        />
        {logs.length ? (
          <>
            <DataTable aria-label={t("page.adminAudit.tableAria")} minWidthClassName="min-w-[1040px]">
              <TableHeader>
                <TableColumn>{t("field.time")}</TableColumn>
                <TableColumn>{t("field.actor")}</TableColumn>
                <TableColumn>{t("field.action")}</TableColumn>
                <TableColumn>{t("field.summary")}</TableColumn>
                <TableColumn>{t("field.resource")}</TableColumn>
                <TableColumn>IP</TableColumn>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id.toString()}>
                    <TableCell>
                      <span className="whitespace-nowrap text-sm text-muted">
                        {formatDate(log.createdAt)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="text-sm font-semibold">
                          {log.actor ? log.actor.displayName : t("audit.systemActor")}
                        </p>
                        {log.actor ? (
                          <p className="mt-0.5 text-xs text-muted">{log.actor.username}</p>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="min-w-[9rem]" title={log.action}>
                        <p className="text-sm font-semibold text-foreground">
                          {auditActionLabel(log.action, t)}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="max-w-md text-sm leading-6 text-foreground">
                        {auditPrimaryText(log.action, log.summary, t)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-muted">
                        {auditResourceTypeLabel(log.resourceType, t)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs text-muted tabular-nums">
                        {log.ipAddress || "—"}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </DataTable>
            <Suspense fallback={null}>
              <TablePagination page={page} pageSize={pageSize} total={total} />
            </Suspense>
          </>
        ) : (
          <EmptyState
            icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
            title={t("page.adminAudit.noAuditTitle")}
            description={t("page.adminAudit.noAuditDescription")}
          />
        )}
      </Panel>
    </PageReveal>
  );
}
