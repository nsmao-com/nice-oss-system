import type { Metadata } from "next";
import { getTranslator } from "@/lib/i18n/server";
import { Suspense } from "react";

import { CreateUserDialog } from "@/components/admin/create-user-dialog";
import { UserRowActions } from "@/components/admin/user-row-actions";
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
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { TablePagination } from "@/components/ui/table-pagination";
import { ObjectStatus, UserRole, UserStatus } from "@/generated/prisma/enums";
import { requirePageAdmin } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { formatBytes, formatDate } from "@/lib/format";
import {
  clampPage,
  paginationOffset,
  parsePage,
  parsePageSize,
} from "@/lib/pagination";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.adminUsers.title") };
}

type PageProps = {
  searchParams: Promise<{ page?: string; pageSize?: string }>;
};

export default async function AdminUsersPage({ searchParams }: PageProps) {
  const { t } = await getTranslator();
  await requirePageAdmin();
  const params = await searchParams;
  const pageSize = parsePageSize(params.pageSize);
  const requestedPage = parsePage(params.page);

  const [total, adminCount, activeCount] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { role: UserRole.ADMIN } }),
    db.user.count({ where: { status: UserStatus.ACTIVE } }),
  ]);
  const page = clampPage(requestedPage, total, pageSize);

  const users = await db.user.findMany({
    orderBy: { createdAt: "desc" },
    skip: paginationOffset(page, pageSize),
    take: pageSize,
  });

  const rows = await Promise.all(
    users.map(async (user) => {
      const usage = await db.storageObject.aggregate({
        where: { status: ObjectStatus.ACTIVE, bucket: { ownerId: user.id } },
        _sum: { sizeBytes: true },
        _count: { _all: true },
      });
      return {
        ...user,
        usedBytes: usage._sum.sizeBytes ?? BigInt(0),
        objectCount: usage._count._all,
      };
    }),
  );

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.adminUsers.eyebrow"
        title="page.adminUsers.title"
        description="page.adminUsers.description"
        actions={<CreateUserDialog />}
      />

      <Panel className="mt-8">
        <PanelHeader
          eyebrow="Accounts"
          title={t("page.adminUsers.listTitle")}
          description={t("page.adminUsers.listDescription", {
            total,
            active: activeCount,
            admin: adminCount,
          })}
        />
        {rows.length ? (
          <>
            <DataTable aria-label={t("page.adminUsers.tableAria")} minWidthClassName="min-w-[980px]">
              <TableHeader>
                <TableColumn>{t("field.account")}</TableColumn>
                <TableColumn>{t("field.role")}</TableColumn>
                <TableColumn>{t("field.status")}</TableColumn>
                <TableColumn>{t("field.usage")}</TableColumn>
                <TableColumn>{t("field.quota")}</TableColumn>
                <TableColumn>{t("field.lastLogin")}</TableColumn>
                <TableColumn className="text-right">{t("action.operations")}</TableColumn>
              </TableHeader>
              <TableBody>
                {rows.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div>
                        <p className="text-sm font-semibold">{user.displayName}</p>
                        <p className="mt-0.5 font-mono text-[0.65rem] uppercase tracking-wide text-muted tabular-nums">
                          {user.username}
                          {user.email ? ` · ${user.email}` : ""}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <StatusChip
                        label={user.role === "ADMIN" ? t("role.admin") : t("role.user")}
                        tone={user.role === "ADMIN" ? "accent" : "default"}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <StatusChip
                        label={
                          user.status === "ACTIVE" ? t("status.enabled") : t("status.inactive")
                        }
                        tone={user.status === "ACTIVE" ? "success" : "danger"}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">
                        <span className="font-medium">{formatBytes(user.usedBytes)}</span>
                        <span className="mt-0.5 block text-xs text-muted">
                          {t("page.adminUsers.objectCount", { count: user.objectCount })}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs tabular-nums">
                        {formatBytes(user.storageQuotaBytes)}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span className="text-sm text-muted">
                        {user.lastLoginAt ? formatDate(user.lastLoginAt) : t("status.neverLoggedIn")}
                      </span>
                    </TableCell>
                    <TableCell className="min-w-[8rem] text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <UserRowActions
                          user={{
                            id: user.id,
                            username: user.username,
                            displayName: user.displayName,
                            email: user.email,
                            role: user.role,
                            status: user.status,
                            storageQuotaBytes: user.storageQuotaBytes.toString(),
                          }}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </DataTable>
            <Suspense fallback={null}>
              <TablePagination page={page} pageSize={pageSize} total={total} />
            </Suspense>
          </>
        ) : null}
      </Panel>
    </PageReveal>
  );
}
