import { FileArchive, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import { ObjectActions } from "@/components/objects/object-actions";
import { TrashBulkActions } from "@/components/objects/trash-bulk-actions";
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

type PageProps = {
  searchParams: Promise<{ page?: string; pageSize?: string; q?: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.trash.title") };
}

export default async function TrashPage({ searchParams }: PageProps) {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const pageSize = parsePageSize(params.pageSize);
  const requestedPage = parsePage(params.page);

  const where: Prisma.StorageObjectWhereInput = {
    status: ObjectStatus.DELETED,
    ...(user.role === UserRole.ADMIN ? {} : { bucket: { ownerId: user.id } }),
    ...(query
      ? {
          OR: [
            { objectKey: { contains: query } },
            { originalName: { contains: query } },
            { bucket: { name: { contains: query } } },
          ],
        }
      : {}),
  };

  const total = await db.storageObject.count({ where });
  const page = clampPage(requestedPage, total, pageSize);

  const objects = await db.storageObject.findMany({
    where,
    include: { bucket: { select: { id: true, name: true, slug: true } } },
    orderBy: { deletedAt: "desc" },
    skip: paginationOffset(page, pageSize),
    take: pageSize,
  });

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.trash.eyebrow"
        title="page.trash.title"
        description="page.trash.description"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <LinkButton href="/objects" size="sm" variant="secondary">
              {t("page.trash.allObjects")}
            </LinkButton>
            <TrashBulkActions disabled={total === 0} total={total} />
          </div>
        }
      />

      <Panel className="mt-6">
        <PanelHeader
          eyebrow="Deleted objects"
          title={t("page.trash.deletedTitle")}
          description={t("page.trash.deletedDescription", { total })}
        />
        {objects.length ? (
          <>
            <DataTable aria-label={t("page.trash.tableAria")} minWidthClassName="min-w-[980px]">
              <TableHeader>
                <TableColumn>{t("field.object")}</TableColumn>
                <TableColumn>{t("field.bucket")}</TableColumn>
                <TableColumn>{t("field.size")}</TableColumn>
                <TableColumn>{t("field.deletedAt")}</TableColumn>
                <TableColumn className="text-right">{t("action.operations")}</TableColumn>
              </TableHeader>
              <TableBody>
                {objects.map((object) => (
                  <TableRow key={object.id}>
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-default text-muted">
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
                    <TableCell>
                      <span className="text-sm text-muted">
                        {object.deletedAt ? formatDate(object.deletedAt) : formatDate(object.updatedAt)}
                      </span>
                    </TableCell>
                    <TableCell className="min-w-[14rem] text-right">
                      <ObjectActions
                        compact
                        objectId={object.id}
                        objectKey={object.objectKey}
                        status="DELETED"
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
            icon={<Trash2 className="h-6 w-6" aria-hidden="true" />}
            title={t("page.trash.emptyTitle")}
            description={t("page.trash.emptyDescription")}
            action={
              <LinkButton href="/objects" variant="primary">
                {t("page.trash.goObjects")}
              </LinkButton>
            }
          />
        )}
      </Panel>
    </PageReveal>
  );
}
