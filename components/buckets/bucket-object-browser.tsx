"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Spinner } from "@heroui/react";
import {
  ChevronRight,
  FileArchive,
  Folder,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { CreateFolderDialog } from "@/components/buckets/create-folder-dialog";
import { FetchUrlDialog } from "@/components/buckets/fetch-url-dialog";
import { BatchShareDialog } from "@/components/shares/batch-share-dialog";
import { ObjectActions } from "@/components/objects/object-actions";
import { PrefixShareDialog } from "@/components/shares/prefix-share-dialog";
import { AppCheckbox } from "@/components/ui/app-checkbox";
import {
  DataTable,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { StatusMessage } from "@/components/ui/status-message";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { formatBytes, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type FolderItem = {
  name: string;
  prefix: string;
  objectCount: number;
  sizeBytes: string;
};

type FileItem = {
  id: string;
  objectKey: string;
  name: string;
  sizeBytes: string;
  mimeType: string;
  status: "ACTIVE" | "DELETED";
  createdAt: string;
  updatedAt: string;
  originalName: string;
  checksumSha256: string;
  etag: string;
};

type Crumb = { label: string; prefix: string };

export function BucketObjectBrowser({
  bucketId,
  currentPrefix,
  folders,
  files,
  crumbs,
  disabled = false,
}: {
  bucketId: string;
  currentPrefix: string;
  folders: FolderItem[];
  files: FileItem[];
  crumbs: Crumb[];
  disabled?: boolean;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeFiles = useMemo(
    () => files.filter((item) => item.status === "ACTIVE"),
    [files],
  );

  function toggle(id: string, checked: boolean) {
    setSelected((current) => {
      if (checked) {
        return current.includes(id) ? current : [...current, id];
      }
      return current.filter((item) => item !== id);
    });
  }

  function toggleAll(checked: boolean) {
    setSelected(checked ? activeFiles.map((item) => item.id) : []);
  }

  const allSelected = activeFiles.length > 0 && selected.length === activeFiles.length;
  const someSelected = selected.length > 0 && selected.length < activeFiles.length;

  async function bulkDelete() {
    if (!selected.length || pending || disabled) return;
    const count = selected.length;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/buckets/${bucketId}/objects/bulk-delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectIds: selected }),
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        const message = payload.error || t("bucket.browser.bulkDeleteFailed");
        setError(message);
        notifyError(t("bucket.browser.bulkDeleteFailed"), message);
        return;
      }
      setSelected([]);
      notifySuccess(t("bucket.browser.deletedCount", { count }), t("bucket.browser.relatedShareLinksAreInactive"));
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : t("bucket.browser.bulkDeleteFailed");
      setError(message);
      notifyError(t("bucket.browser.bulkDeleteFailed"), message);
    } finally {
      setPending(false);
    }
  }

  async function bulkZip() {
    if (!selected.length || pending || disabled) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/buckets/${bucketId}/objects/bulk-zip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectIds: selected }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        const message = payload?.error || t("bucket.browser.bulkDownloadFailed");
        setError(message);
        notifyError(t("bucket.browser.bulkDownloadFailed"), message);
        return;
      }
      const blob = await response.blob();
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = `nice-oss-${Date.now()}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(href);
      notifySuccess(t("bucket.browser.packagedCount", { count: selected.length }));
    } catch (err) {
      const message = err instanceof Error ? err.message : t("bucket.browser.bulkDownloadFailed");
      setError(message);
      notifyError(t("bucket.browser.bulkDownloadFailed"), message);
    } finally {
      setPending(false);
    }
  }

  function hrefForPrefix(prefix: string) {
    const base = `/buckets/${bucketId}`;
    return prefix ? `${base}?prefix=${encodeURIComponent(prefix)}` : base;
  }

  return (
    <div>
      <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <nav className="flex min-w-0 flex-wrap items-center gap-1 text-sm" aria-label={t("field.path")}>
          <Link className="font-semibold text-accent hover:underline" href={hrefForPrefix("")}>
            {t("bucket.browser.root")}
          </Link>
          {crumbs.map((crumb) => (
            <span key={crumb.prefix} className="inline-flex items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              <Link className="font-medium text-foreground hover:text-accent" href={hrefForPrefix(crumb.prefix)}>
                {crumb.label}
              </Link>
            </span>
          ))}
        </nav>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <CreateFolderDialog bucketId={bucketId} currentPrefix={currentPrefix} disabled={disabled} />
          <FetchUrlDialog bucketId={bucketId} currentPrefix={currentPrefix} disabled={disabled} />
          <PrefixShareDialog bucketId={bucketId} disabled={disabled} prefix={currentPrefix} />
          <BatchShareDialog
            disabled={disabled}
            targets={activeFiles
              .filter((item) => selected.includes(item.id))
              .map((item) => ({ objectId: item.id, objectKey: item.objectKey }))}
            onComplete={() => setSelected([])}
          />
          <Button
            isDisabled={!selected.length || pending || disabled}
            size="sm"
            type="button"
            variant="secondary"
            onPress={() => void bulkZip()}
          >
            {pending ? (
              <Spinner color="current" size="sm" />
            ) : (
              <FileArchive className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t("bucket.browser.bulkDownload")}
          </Button>
          <span className="text-xs text-muted">
            {t("bucket.browser.summary", { folders: folders.length, files: files.length })}
            {currentPrefix ? ` · ${currentPrefix}` : ""}
          </span>
          <Button
            isDisabled={!selected.length || pending || disabled}
            size="sm"
            type="button"
            variant="danger-soft"
            onPress={() => void bulkDelete()}
          >
            {pending ? <Spinner color="current" size="sm" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            {t("bucket.browser.deleteSelected", { count: selected.length })}
          </Button>
        </div>
      </div>

      {error ? (
        <div className="px-5 pt-4">
          <StatusMessage tone="error">{error}</StatusMessage>
        </div>
      ) : null}

      {!folders.length && !files.length ? (
        <EmptyState
          icon={<Folder className="h-6 w-6" aria-hidden="true" />}
          title={currentPrefix ? t("bucket.browser.thisFolderIsEmpty") : t("bucket.browser.noObjectsYet")}
          description={
            currentPrefix
              ? t("bucket.browser.useObjectKeysWithPathsEGDocsAPdfToCreateFolders")
              : t("bucket.browser.dragFilesToTheUploadAreaOrUsePathPrefixesForFold")
          }
        />
      ) : (
        <DataTable aria-label={t("bucket.browser.bucketObjectBrowser")} minWidthClassName="min-w-[960px]">
          <TableHeader>
            <TableColumn className="w-12">
              <AppCheckbox
                aria-label={t("bucket.browser.selectAllObjects")}
                isDisabled={!activeFiles.length || disabled}
                isIndeterminate={someSelected}
                isSelected={allSelected}
                onChange={toggleAll}
              />
            </TableColumn>
            <TableColumn>{t("field.name")}</TableColumn>
            <TableColumn>{t("object.action.size")}</TableColumn>
            <TableColumn>{t("field.status")}</TableColumn>
            <TableColumn>{t("object.action.lastUpdated")}</TableColumn>
            <TableColumn className="text-right">{t("action.operations")}</TableColumn>
          </TableHeader>
          <TableBody>
            {folders.map((folder) => (
              <TableRow key={folder.prefix}>
                <TableCell>
                  <span className="inline-block w-4" />
                </TableCell>
                <TableCell>
                  <Link
                    className="flex min-w-0 items-center gap-3 py-1 hover:text-accent"
                    href={hrefForPrefix(folder.prefix)}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                      <Folder className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{folder.name}/</span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {t("bucket.browser.objectCountInFolder", { count: folder.objectCount })} ·{" "}
                        {formatBytes(folder.sizeBytes)}
                      </span>
                    </span>
                  </Link>
                </TableCell>
                <TableCell>
                  <span className="font-mono text-xs tabular-nums text-muted">—</span>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <StatusChip label={t("field.folder")} tone="accent" />
                </TableCell>
                <TableCell>
                  <span className="text-sm text-muted">—</span>
                </TableCell>
                <TableCell>
                  <Button size="sm" type="button" variant="ghost" onPress={() => router.push(hrefForPrefix(folder.prefix))}>
                    {t("action.open")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}

            {files.map((object) => {
              const checked = selected.includes(object.id);
              return (
                <TableRow key={object.id}>
                  <TableCell className="w-12">
                    <AppCheckbox
                      aria-label={t("bucket.browser.selectObject", { name: object.name })}
                      isDisabled={object.status !== "ACTIVE" || disabled}
                      isSelected={checked}
                      onChange={(next) => toggle(object.id, next)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-3 py-1">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                        <FileArchive className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className={cn("block max-w-md truncate text-sm font-semibold")}>
                          {object.name}
                        </span>
                        <span className="mt-0.5 block font-mono text-[0.65rem] uppercase tracking-wide text-muted tabular-nums">
                          {object.mimeType}
                        </span>
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs tabular-nums">{formatBytes(object.sizeBytes)}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <StatusChip
                      label={object.status === "ACTIVE" ? t("status.activeLabel") : t("status.deleted")}
                      tone={object.status === "ACTIVE" ? "success" : "default"}
                    />
                  </TableCell>
                  <TableCell>
                    <span className="text-sm text-muted">{formatDate(object.updatedAt)}</span>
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
                        sizeBytes: object.sizeBytes,
                        checksumSha256: object.checksumSha256,
                        etag: object.etag,
                        createdAt: object.createdAt,
                        updatedAt: object.updatedAt,
                      }}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </DataTable>
      )}
    </div>
  );
}
