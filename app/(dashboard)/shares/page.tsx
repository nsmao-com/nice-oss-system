import { Link2 } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import { ShareRowActions } from "@/components/shares/share-row-actions";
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
import type { Prisma } from "@/generated/prisma/client";
import { UserRole } from "@/generated/prisma/enums";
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
import { shareUrlsFromEncrypted } from "@/lib/shares";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.shares.title") };
}

type PageProps = {
  searchParams: Promise<{ q?: string; status?: string; page?: string; pageSize?: string }>;
};

export default async function SharesPage({ searchParams }: PageProps) {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const statusOptions = [
    { value: "all", label: t("page.shares.filterAll") },
    { value: "live", label: t("page.shares.filterLive") },
    { value: "protected", label: t("page.shares.filterProtected") },
    { value: "revoked", label: t("page.shares.filterRevoked") },
  ];
  const querySuffix = query ? t("common.keywordSuffix", { query }) : "";
  const statusFilter = params.status?.trim() || "all";
  const pageSize = parsePageSize(params.pageSize);
  const requestedPage = parsePage(params.page);
  const now = new Date();

  const where: Prisma.ShareLinkWhereInput = {
    ...(user.role === UserRole.ADMIN
      ? {}
      : {
          OR: [
            { object: { bucket: { ownerId: user.id } } },
            { bucket: { ownerId: user.id } },
          ],
        }),
  };

  if (query) {
    where.AND = [
      {
        OR: [
          { label: { contains: query } },
          { object: { objectKey: { contains: query } } },
          { object: { originalName: { contains: query } } },
          { object: { bucket: { name: { contains: query } } } },
          { prefix: { contains: query } },
          { bucket: { name: { contains: query } } },
        ],
      },
    ];
  }

  // Status filters pushed to DB where possible so pagination totals stay accurate.
  if (statusFilter === "live") {
    where.isActive = true;
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    ];
  } else if (statusFilter === "protected") {
    where.isActive = true;
    where.passwordHash = { not: null };
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    ];
  } else if (statusFilter === "revoked") {
    where.OR = [{ isActive: false }, { expiresAt: { lte: now } }];
  }

  const total = await db.shareLink.count({ where });
  const page = clampPage(requestedPage, total, pageSize);

  const [shares, liveCount] = await Promise.all([
    db.shareLink.findMany({
      where,
      include: {
        object: {
          include: { bucket: { select: { id: true, name: true, slug: true } } },
        },
        bucket: { select: { id: true, name: true, slug: true } },
        createdBy: { select: { displayName: true, username: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: paginationOffset(page, pageSize),
      take: pageSize,
    }),
    db.shareLink.count({
      where: {
        ...(user.role === UserRole.ADMIN
          ? {}
          : {
              OR: [
                { object: { bucket: { ownerId: user.id } } },
                { bucket: { ownerId: user.id } },
              ],
            }),
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
  ]);

  const rows = shares.map((share) => {
    const expired = Boolean(share.expiresAt && share.expiresAt <= now);
    const limitedOut = share.maxDownloads !== null && share.downloadCount >= share.maxDownloads;
    const live = share.isActive && !expired && !limitedOut;
    let url: string | null = null;
    let urlWithSuffix: string | null = null;
    let pageUrl: string | null = null;
    try {
      if (live) {
        const urls = shareUrlsFromEncrypted(
          share.tokenEncrypted,
          share.object?.originalName || share.object?.objectKey || share.prefix || "share",
        );
        url = urls.direct;
        urlWithSuffix = urls.directWithSuffix;
        pageUrl = urls.page;
      }
    } catch {
      url = null;
      urlWithSuffix = null;
      pageUrl = null;
    }

    const statusLabel = !share.isActive
      ? t("share.status.revoked")
      : expired
        ? t("share.status.expired")
        : limitedOut
          ? t("share.status.limitReached")
          : share.passwordHash
            ? t("share.status.protected")
            : t("share.status.live");

    return {
      ...share,
      live,
      url,
      urlWithSuffix,
      pageUrl,
      statusLabel,
      statusTone: live
        ? share.passwordHash
          ? ("warning" as const)
          : ("success" as const)
        : ("default" as const),
    };
  });

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.shares.eyebrow"
        title="page.shares.title"
        description="page.shares.description"
        actions={
          <LinkButton href="/objects" variant="primary">
            {t("page.shares.goObjects")}
          </LinkButton>
        }
      />

      <div className="mt-6">
        <Suspense fallback={null}>
          <InventoryFilters
            searchPlaceholder={t("page.shares.searchPlaceholder")}
            statusOptions={statusOptions}
          />
        </Suspense>
      </div>

      <Panel className="mt-5">
        <PanelHeader
          eyebrow="Share center"
          title={t("page.shares.listTitle")}
          description={t("page.shares.listDescription", {
            total,
            live: liveCount,
            querySuffix,
          })}
        />
        {rows.length ? (
          <>
            <DataTable aria-label={t("page.shares.tableAria")} minWidthClassName="min-w-[1080px]">
              <TableHeader>
                <TableColumn>{t("field.object")}</TableColumn>
                <TableColumn>{t("field.note")}</TableColumn>
                <TableColumn>{t("field.status")}</TableColumn>
                <TableColumn>{t("field.downloads")}</TableColumn>
                <TableColumn>{t("field.expiry")}</TableColumn>
                <TableColumn>{t("field.created")}</TableColumn>
                <TableColumn className="text-right">{t("action.operations")}</TableColumn>
              </TableHeader>
              <TableBody>
                {rows.map((share) => {
                  const bucket = share.object?.bucket ?? share.bucket;
                  const objectKey = share.object?.objectKey ?? share.prefix ?? "—";
                  const sizeBytes = share.object?.sizeBytes ?? BigInt(0);
                  return (
                  <TableRow key={share.id}>
                    <TableCell>
                      <div className="min-w-0">
                        <p className="max-w-xs truncate text-sm font-semibold">
                          {objectKey}
                        </p>
                        {bucket ? (
                        <LinkButton
                          className="mt-1 h-auto px-0 text-xs"
                          href={`/buckets/${bucket.id}`}
                          size="sm"
                          variant="ghost"
                        >
                          {bucket.name} · {formatBytes(sizeBytes)}
                        </LinkButton>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-muted">{share.label || "—"}</span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <StatusChip label={share.statusLabel} tone={share.statusTone} />
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs tabular-nums">
                        {share.downloadCount}
                        {share.maxDownloads !== null ? ` / ${share.maxDownloads}` : ""}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-muted">
                        {share.expiresAt ? formatDate(share.expiresAt) : t("unit.noExpiry")}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm text-muted">
                        {formatDate(share.createdAt, false)}
                        {user.role === UserRole.ADMIN ? (
                          <span className="mt-0.5 block text-xs">{share.createdBy.displayName}</span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="min-w-[14rem] text-right">
                      <ShareRowActions
                        isActive={share.live}
                        objectKey={objectKey}
                        pageUrl={share.pageUrl}
                        shareId={share.id}
                        url={share.url}
                        urlWithSuffix={share.urlWithSuffix}
                      />
                    </TableCell>
                  </TableRow>
                  );
                })}
              </TableBody>
            </DataTable>
            <Suspense fallback={null}>
              <TablePagination page={page} pageSize={pageSize} total={total} />
            </Suspense>
          </>
        ) : (
          <EmptyState
            icon={<Link2 className="h-6 w-6" aria-hidden="true" />}
            title={
              query || statusFilter !== "all"
                ? t("page.shares.noMatchTitle")
                : t("page.shares.emptyTitle")
            }
            description={
              query || statusFilter !== "all"
                ? t("page.shares.noMatchDescription")
                : t("page.shares.emptyDescription")
            }
            action={
              <LinkButton href="/objects" variant="primary">
                {t("page.shares.viewObjects")}
              </LinkButton>
            }
          />
        )}
      </Panel>
    </PageReveal>
  );
}
