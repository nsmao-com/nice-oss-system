import { FileArchive, Files } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import { ObjectActions } from "@/components/objects/object-actions";
import {
  DataTable,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { InventoryFilters } from "@/components/ui/inventory-filters";
import { LinkButton } from "@/components/ui/link-button";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusChip } from "@/components/ui/status-chip";
import { TablePagination } from "@/components/ui/table-pagination";
import { ObjectStatus, UserRole } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { requirePageUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { formatBytes, formatDate } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";
import {
  clampPage,
  paginationOffset,
  parsePage,
  parsePageSize,
} from "@/lib/pagination";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.objects.title") };
}

type PageProps = {
  searchParams: Promise<{ q?: string; status?: string; page?: string; pageSize?: string }>;
};

export default async function ObjectsPage({ searchParams }: PageProps) {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const statusOptions = [
    { value: "active", label: t("page.objects.filterActive") },
    { value: "deleted", label: t("page.objects.filterDeleted") },
    { value: "all", label: t("filter.all") },
  ];

  const querySuffix = query ? t("common.keywordSuffix", { query }) : "";
  const statusFilter = params.status?.trim() || "active";
  const pageSize = parsePageSize(params.pageSize);
  const requestedPage = parsePage(params.page);

  const where: Prisma.StorageObjectWhereInput = {
    ...(user.role === UserRole.ADMIN ? {} : { bucket: { ownerId: user.id } }),
  };

  if (statusFilter === "active") {
    where.status = ObjectStatus.ACTIVE;
  } else if (statusFilter === "deleted") {
    where.status = ObjectStatus.DELETED;
  }

  if (query) {
    where.OR = [
      { objectKey: { contains: query } },
      { originalName: { contains: query } },
      { mimeType: { contains: query } },
      { bucket: { name: { contains: query } } },
      { bucket: { slug: { contains: query } } },
    ];
  }

  const total = await db.storageObject.count({ where });
  const page = clampPage(requestedPage, total, pageSize);

  const activeWhere: Prisma.StorageObjectWhereInput = {
    ...(user.role === UserRole.ADMIN ? {} : { bucket: { ownerId: user.id } }),
    status: ObjectStatus.ACTIVE,
    ...(query
      ? {
          OR: [
            { objectKey: { contains: query } },
            { originalName: { contains: query } },
            { mimeType: { contains: query } },
            { bucket: { name: { contains: query } } },
            { bucket: { slug: { contains: query } } },
          ],
        }
      : {}),
  };

  const [objects, activeTotal] = await Promise.all([
    db.storageObject.findMany({
      where,
      include: { bucket: { select: { id: true, name: true, slug: true } } },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      skip: paginationOffset(page, pageSize),
      take: pageSize,
    }),
    db.storageObject.count({ where: activeWhere }),
  ]);

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.objects.eyebrow"
        title="page.objects.title"
        description="page.objects.description"
        actions={
          <LinkButton href="/buckets" variant="primary">
            {t("page.objects.manageBuckets")}
          </LinkButton>
        }
      />

      <div className="mt-6">
        <Suspense fallback={null}>
          <InventoryFilters
            searchPlaceholder={t("page.objects.searchPlaceholder")}
            statusOptions={statusOptions}
          />
        </Suspense>
      </div>

      <Panel className="mt-5">
        <PanelHeader
          eyebrow="Inventory"
          title={t("page.objects.listTitle")}
          description={t("page.objects.listDescription", {
            total,
            active: activeTotal,
            querySuffix,
          })}
          actions={
            <LinkButton href="/trash" size="sm" variant="secondary">
              {t("page.objects.openTrash")}
            </LinkButton>
          }
        />
        {objects.length ? (
          <>
            <DataTable aria-label={t("page.objects.tableAria")} minWidthClassName="min-w-[980px]">
              <TableHeader>
                <TableColumn>{t("field.object")}</TableColumn>
                <TableColumn>{t("field.bucket")}</TableColumn>
                <TableColumn>{t("field.size")}</TableColumn>
                <TableColumn>{t("field.status")}</TableColumn>
                <TableColumn>{t("object.action.uploadedAt")}</TableColumn>
                <TableColumn className="text-right">{t("action.operations")}</TableColumn>
              </TableHeader>
              <TableBody>
                {objects.map((object) => (
                  <TableRow key={object.id}>
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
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
                      <LinkButton href={`/buckets/${object.bucket.id}`} size="sm" variant="ghost">
                        {object.bucket.name}
                      </LinkButton>
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs tabular-nums">
                        {formatBytes(object.sizeBytes)}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <StatusChip
                        label={
                          object.status === ObjectStatus.ACTIVE
                            ? t("status.activeLabel")
                            : t("status.deleted")
                        }
                        tone={object.status === ObjectStatus.ACTIVE ? "success" : "default"}
                      />
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-muted">{formatDate(object.createdAt)}</span>
                    </TableCell>
                    <TableCell className="min-w-[14rem] text-right">
                      <ObjectActions
                        compact
                        objectId={object.id}
                        objectKey={object.objectKey}
                        status={object.status}
                        meta={{
                          originalName: object.originalName,
                          mimeType: object.mimeType,
                          sizeBytes: object.sizeBytes.toString(),
                          checksumSha256: object.checksumSha256,
                          etag: object.etag,
                          createdAt: object.createdAt.toISOString(),
                          updatedAt: object.updatedAt.toISOString(),
                        }}
                      />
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
            icon={<Files className="h-6 w-6" aria-hidden="true" />}
            title={
              query || statusFilter !== "all"
                ? t("page.objects.noMatchTitle")
                : t("page.objects.emptyTitle")
            }
            description={
              query || statusFilter !== "all"
                ? t("page.objects.noMatchDescription")
                : t("page.objects.emptyDescription")
            }
            action={
              <LinkButton href="/buckets" variant="primary">
                {t("page.objects.createBucket")}
              </LinkButton>
            }
          />
        )}
      </Panel>
    </PageReveal>
  );
}
