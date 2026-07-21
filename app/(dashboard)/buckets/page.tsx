import { Archive, ArrowUpRight, Box, Boxes, FileStack, HardDrive } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { BucketActions } from "@/components/buckets/bucket-actions";
import { CreateBucketDialog } from "@/components/buckets/create-bucket-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { PageReveal, StaggerItem } from "@/components/motion/page-reveal";
import { EmptyState } from "@/components/ui/empty-state";
import { ObjectStatus, UserRole } from "@/generated/prisma/enums";
import { requirePageUser } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { formatBytes, formatDate } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.buckets.title") };
}

export default async function BucketsPage() {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const buckets = await db.bucket.findMany({
    where: user.role === UserRole.ADMIN ? {} : { ownerId: user.id },
    include: { owner: { select: { displayName: true, username: true } } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
  const usage = buckets.length
    ? await db.storageObject.groupBy({
        by: ["bucketId"],
        where: {
          bucketId: { in: buckets.map((bucket) => bucket.id) },
          status: ObjectStatus.ACTIVE,
        },
        _sum: { sizeBytes: true },
        _count: { _all: true },
      })
    : [];
  const usageByBucket = new Map(usage.map((item) => [item.bucketId, item]));

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.buckets.eyebrow"
        title="page.buckets.title"
        description="page.buckets.description"
        actions={<CreateBucketDialog />}
      />

      {buckets.length ? (
        <section className="mt-8 grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
          {buckets.map((bucket) => {
            const bucketUsage = usageByBucket.get(bucket.id);
            const archived = bucket.status === "ARCHIVED";
            return (
              <StaggerItem key={bucket.id}>
                <div className="group relative flex min-h-72 flex-col overflow-hidden rounded-3xl border border-border bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-accent/40 hover:shadow-lg">
                  <Link className="block flex-1" href={`/buckets/${bucket.id}`}>
                    <div className="border-b border-border bg-white px-6 py-5">
                      <div className="flex items-start justify-between gap-3">
                        <span
                          className={
                            archived
                              ? "flex h-12 w-12 items-center justify-center rounded-2xl bg-default text-muted"
                              : "flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground shadow-sm"
                          }
                        >
                          {archived ? (
                            <Archive className="h-5 w-5" aria-hidden="true" />
                          ) : (
                            <Box className="h-5 w-5" aria-hidden="true" />
                          )}
                        </span>
                        <ArrowUpRight
                          className="h-5 w-5 text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-2xl font-bold tracking-tight">{bucket.name}</h2>
                        {archived ? (
                          <span className="rounded-full bg-default px-2.5 py-1 text-[0.65rem] font-semibold uppercase tracking-wider text-muted">
                            Archived
                          </span>
                        ) : (
                          <span className="rounded-full bg-accent/10 px-2.5 py-1 text-[0.65rem] font-semibold uppercase tracking-wider text-accent">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate font-mono text-[0.68rem] tracking-[0.07em] text-muted tabular-nums">
                        {bucket.slug}
                      </p>
                    </div>
                    <div className="px-6 py-5">
                      <p className="line-clamp-2 min-h-12 text-sm leading-6 text-muted">
                        {bucket.description || t("page.buckets.noDescription")}
                      </p>
                      <div className="mt-6 grid grid-cols-2 gap-3">
                        <div className="rounded-2xl border border-border bg-white px-3 py-3">
                          <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-accent">
                            Objects
                          </p>
                          <p className="mt-1 flex items-center text-lg font-bold">
                            <FileStack className="mr-2 h-4 w-4 text-accent" aria-hidden="true" />
                            {bucketUsage?._count._all ?? 0}
                          </p>
                        </div>
                        <div className="rounded-2xl border border-border bg-white px-3 py-3">
                          <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-accent">
                            Stored
                          </p>
                          <p className="mt-1 flex items-center text-lg font-bold">
                            <HardDrive className="mr-2 h-4 w-4 text-accent" aria-hidden="true" />
                            {formatBytes(bucketUsage?._sum.sizeBytes ?? BigInt(0))}
                          </p>
                        </div>
                      </div>
                      <p className="mt-5 text-xs text-muted">
                        {user.role === UserRole.ADMIN ? `${bucket.owner.displayName} · ` : ""}
                        {t("page.buckets.createdAt", { date: formatDate(bucket.createdAt, false) })}
                      </p>
                    </div>
                  </Link>

                  <div className="border-t border-border px-4 py-3">
                    <BucketActions
                      allowDelete
                      bucketId={bucket.id}
                      bucketName={bucket.name}
                      compact
                      showSettings
                      status={bucket.status}
                    />
                  </div>
                </div>
              </StaggerItem>
            );
          })}
        </section>
      ) : (
        <section className="mt-8 rounded-3xl border border-border bg-white shadow-sm">
          <EmptyState
            icon={<Boxes className="h-6 w-6" aria-hidden="true" />}
            title={t("page.buckets.emptyTitle")}
            description={t("page.buckets.emptyDescription")}
            action={<CreateBucketDialog />}
          />
        </section>
      )}
    </PageReveal>
  );
}
