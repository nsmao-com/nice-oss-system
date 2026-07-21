"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import {
  Copy,
  Download,
  Eye,
  Fingerprint,
  Info,
  Link2,
  PencilLine,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { CreateShareDialog } from "@/components/shares/create-share-dialog";
import { ObjectPreviewDialog } from "@/components/objects/object-preview-dialog";
import { AppCheckbox } from "@/components/ui/app-checkbox";
import { CopyButton } from "@/components/ui/copy-button";
import { Field } from "@/components/ui/field";
import { MoreActions, type MoreActionItem } from "@/components/ui/more-actions";
import { StatusMessage } from "@/components/ui/status-message";
import { ModalHeaderBlock, TruncatedText } from "@/components/ui/truncated-text";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { triggerDownload } from "@/lib/client/download";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { previewKindFor } from "@/lib/client/object-preview";
import { formatBytes, formatDate } from "@/lib/format";

type ObjectMeta = {
  originalName: string;
  mimeType: string;
  sizeBytes: string;
  checksumSha256: string;
  etag: string;
  createdAt: string;
  updatedAt: string;
};

export function ObjectActions({
  objectId,
  objectKey,
  status,
  compact = false,
  meta,
}: {
  objectId: string;
  objectKey: string;
  status: "ACTIVE" | "DELETED";
  compact?: boolean;
  meta?: ObjectMeta;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [renameOpen, setRenameOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [permanent, setPermanent] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [nextKey, setNextKey] = useState(objectKey);
  const [copyKey, setCopyKey] = useState(`${objectKey}.copy`);
  const size = compact ? "sm" : "md";
  const canPreview = Boolean(
    meta && previewKindFor(meta.mimeType, objectKey || meta.originalName),
  );

  const deletedMoreItems = useMemo<MoreActionItem[]>(() => {
    if (!meta) return [];
    return [
      {
        id: "details",
        label: t("action.details"),
        icon: <Info className="h-3.5 w-3.5" aria-hidden="true" />,
      },
    ];
  }, [meta, t]);

  const activeMoreItems = useMemo<MoreActionItem[]>(() => {
    const items: MoreActionItem[] = [];
    if (meta) {
      items.push({
        id: "details",
        label: t("action.details"),
        icon: <Info className="h-3.5 w-3.5" aria-hidden="true" />,
      });
    }
    if (canPreview) {
      items.push({
        id: "preview",
        label: t("action.preview"),
        icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
      });
    }
    items.push(
      {
        id: "presign",
        label: t("object.action.presign"),
        icon: <Link2 className="h-3.5 w-3.5" aria-hidden="true" />,
        isDisabled: isPending,
      },
      {
        id: "copy",
        label: t("common.copy"),
        icon: <Copy className="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: "rename",
        label: t("action.rename"),
        icon: <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />,
      },
    );
    return items;
  }, [canPreview, isPending, meta, t]);

  function handleActiveMoreAction(id: string) {
    if (id === "details") setDetailOpen(true);
    if (id === "preview") setPreviewOpen(true);
    if (id === "presign") void createPresign();
    if (id === "copy") {
      setCopyKey(`${objectKey}.copy`);
      setError(null);
      setFieldErrors({});
      setCopyOpen(true);
    }
    if (id === "rename") {
      setNextKey(objectKey);
      setError(null);
      setFieldErrors({});
      setRenameOpen(true);
    }
  }

  async function createPresign() {
    if (isPending) return;
    setIsPending(true);
    try {
      const response = await fetch(`/api/objects/${objectId}/presign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expiresInSeconds: 900 }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("object.action.failedToGeneratePresignedUrl"));
        notifyError(t("object.action.failedToGeneratePresignedUrl"), parsed.summary);
        return;
      }
      const payload = (await response.json()) as { url?: string; expiresInSeconds?: number };
      if (!payload.url) {
        notifyError(t("object.action.failedToGeneratePresignedUrl"), t("object.action.noDownloadUrlReturned"));
        return;
      }
      await navigator.clipboard.writeText(payload.url);
      notifySuccess(
        t("object.action.presignedLinkCopied"),
        t("object.action.presignExpiryHint", { seconds: payload.expiresInSeconds ?? 900 }),
      );
    } catch {
      notifyError(t("object.action.failedToGeneratePresignedUrl"), t("common.networkErrorRetry"));
    } finally {
      setIsPending(false);
    }
  }

  async function rename() {
    if (isPending) return;
    setError(null);
    setFieldErrors({});
    setIsPending(true);

    try {
      const response = await fetch(`/api/objects/${objectId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectKey: nextKey }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("object.action.renameFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("object.action.renameFailed"), parsed.summary);
        return;
      }
      setRenameOpen(false);
      notifySuccess(t("object.action.objectRenamed"));
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setIsPending(false);
    }
  }

  async function copyObject() {
    if (isPending) return;
    setError(null);
    setFieldErrors({});
    setIsPending(true);
    try {
      const response = await fetch(`/api/objects/${objectId}/copy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectKey: copyKey }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.copyFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("common.copyFailed"), parsed.summary);
        return;
      }
      setCopyOpen(false);
      notifySuccess(t("object.action.objectCopied"));
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setIsPending(false);
    }
  }

  async function removeObject(forcePermanent: boolean) {
    setError(null);
    setIsPending(true);
    try {
      const response = await fetch(`/api/objects/${objectId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permanent: forcePermanent }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.deleteFailed"));
        setError(parsed.summary);
        notifyError(t("common.deleteFailed"), parsed.summary);
        return;
      }
      setDeleteOpen(false);
      setPurgeOpen(false);
      notifySuccess(
        forcePermanent ? t("object.action.objectPermanentlyDeleted") : t("object.action.objectMovedToTrash"),
        forcePermanent ? t("object.action.filesAndRecordsPurged") : t("bucket.browser.relatedShareLinksAreInactive"),
      );
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setIsPending(false);
    }
  }

  async function restore() {
    setIsPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/objects/${objectId}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.restoreFailed"));
        setError(parsed.summary);
        notifyError(t("action.restoreFailed"), parsed.summary);
        return;
      }
      notifySuccess(t("object.action.objectRestored"));
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setIsPending(false);
    }
  }

  if (status === "DELETED") {
    return (
      <>
        <div className="flex flex-col items-end gap-2">
          {error ? <StatusMessage className="max-w-xs" tone="error">{error}</StatusMessage> : null}
          <div className="flex flex-nowrap items-center justify-end gap-2">
            <Button
              isDisabled={isPending}
              size={size}
              type="button"
              variant="secondary"
              onPress={() => void restore()}
            >
              {isPending ? (
                <Spinner color="current" size="sm" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {t("action.restore")}
            </Button>
            <Button
              isDisabled={isPending}
              size={size}
              type="button"
              variant="danger-soft"
              onPress={() => {
                setError(null);
                setPurgeOpen(true);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t("action.delete")}
            </Button>
            <MoreActions
              items={deletedMoreItems}
              size={size}
              onAction={(id) => {
                if (id === "details") setDetailOpen(true);
              }}
            />
          </div>
        </div>

        {meta ? (
          <ObjectDetailModal
            isOpen={detailOpen}
            meta={meta}
            objectId={objectId}
            objectKey={objectKey}
            onOpenChange={setDetailOpen}
          />
        ) : null}

        <Modal isOpen={purgeOpen} onOpenChange={setPurgeOpen}>
          <Modal.Backdrop>
            <Modal.Container placement="center" size="md">
              <Modal.Dialog>
                <Modal.CloseTrigger />
                <Modal.Header>
                  <Modal.Heading>{t("object.action.permanentlyDeleteObject")}</Modal.Heading>
                  <TruncatedText className="mt-2 w-full text-sm font-semibold text-foreground" text={objectKey} />
                  <p className="mt-2 text-sm text-muted">{t("object.action.purgeTrashDescription")}</p>
                </Modal.Header>
                <Modal.Footer>
                  {error ? <StatusMessage className="mb-3 w-full" tone="error">{error}</StatusMessage> : null}
                  <Button type="button" variant="ghost" onPress={() => setPurgeOpen(false)}>
                    {t("common.cancel")}
                  </Button>
                  <Button
                    isDisabled={isPending}
                    type="button"
                    variant="danger"
                    onPress={() => void removeObject(true)}
                  >
                    {isPending ? <Spinner color="current" size="sm" /> : null}
                    {t("object.action.confirmPermanentDelete")}
                  </Button>
                </Modal.Footer>
              </Modal.Dialog>
            </Modal.Container>
          </Modal.Backdrop>
        </Modal>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-nowrap items-center justify-end gap-2">
        <Button
          size={size}
          type="button"
          variant="secondary"
          onPress={() => triggerDownload(`/api/objects/${objectId}/download`)}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {t("action.download")}
        </Button>
        <CreateShareDialog compact={compact} objectId={objectId} objectKey={objectKey} />
        <Button
          size={size}
          type="button"
          variant="danger-soft"
          onPress={() => {
            setPermanent(false);
            setError(null);
            setDeleteOpen(true);
          }}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t("action.delete")}
        </Button>
        <MoreActions items={activeMoreItems} size={size} onAction={handleActiveMoreAction} />
      </div>

      {meta ? (
        <ObjectDetailModal
          isOpen={detailOpen}
          meta={meta}
          objectId={objectId}
          objectKey={objectKey}
          onOpenChange={setDetailOpen}
        />
      ) : null}

      {meta && canPreview ? (
        <ObjectPreviewDialog
          compact={compact}
          isOpen={previewOpen}
          mimeType={meta.mimeType}
          objectId={objectId}
          objectKey={objectKey}
          showTrigger={false}
          onOpenChange={setPreviewOpen}
        />
      ) : null}

      <Modal isOpen={renameOpen} onOpenChange={setRenameOpen}>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("object.action.renameTitle")}</Modal.Heading>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4">
                <Field
                  error={fieldErrors.objectKey}
                  label={t("object.action.objectPath")}
                  name="objectKey"
                  isRequired
                  value={nextKey}
                  onChange={(event) => setNextKey(event.target.value)}
                />
                {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setRenameOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button isDisabled={isPending} type="button" variant="primary" onPress={() => void rename()}>
                  {isPending ? <Spinner color="current" size="sm" /> : null}
                  {t("action.save")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <Modal isOpen={copyOpen} onOpenChange={setCopyOpen}>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("object.action.copyTitle")}</Modal.Heading>
                <p className="mt-1 text-sm text-muted">{t("object.action.copyDescription")}</p>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4">
                <Field
                  error={fieldErrors.objectKey}
                  label={t("object.action.destinationPath")}
                  name="objectKey"
                  isRequired
                  value={copyKey}
                  onChange={(event) => setCopyKey(event.target.value)}
                />
                {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setCopyOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button isDisabled={isPending} type="button" variant="primary" onPress={() => void copyObject()}>
                  {isPending ? <Spinner color="current" size="sm" /> : null}
                  {t("common.copy")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <Modal
        isOpen={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) setPermanent(false);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{permanent ? t("object.action.permanentlyDeleteObject") : t("object.action.deleteObject")}</Modal.Heading>
                <TruncatedText className="mt-2 w-full text-sm font-semibold text-foreground" text={objectKey} />
                <p className="mt-2 text-sm text-muted">
                  {permanent
                    ? t("object.action.willBePermanentlyDeletedFilesAndRecordsAreRemove")
                    : t("object.action.movesToTrashRelatedSharesStopImmediatelyRestoreO")}
                </p>
              </Modal.Header>
              <Modal.Body>
                <AppCheckbox
                  description={t("object.action.checkedFilesArePurgedImmediatelyWithNoRecovery")}
                  isSelected={permanent}
                  label={t("object.action.permanentDeleteSkipTrash")}
                  onChange={setPermanent}
                />
                {error ? <StatusMessage className="mt-3" tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setDeleteOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button
                  isDisabled={isPending}
                  type="button"
                  variant="danger"
                  onPress={() => void removeObject(permanent)}
                >
                  {isPending ? <Spinner color="current" size="sm" /> : null}
                  {permanent ? t("object.action.confirmPermanentDelete") : t("object.action.moveToTrash")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}

function ObjectDetailModal({
  isOpen,
  onOpenChange,
  objectId,
  objectKey,
  meta,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  objectId: string;
  objectKey: string;
  meta: ObjectMeta;
}) {
  const { t } = useI18n();

  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="lg">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <ModalHeaderBlock
                icon={
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
                    <Fingerprint className="h-4 w-4" aria-hidden="true" />
                  </span>
                }
                subtitle={objectKey}
                title={<Modal.Heading>{t("object.action.detailsTitle")}</Modal.Heading>}
              />
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-3">
              <DetailRow label={t("object.action.originalFilename")} value={meta.originalName} />
              <DetailRow label={t("object.action.mimeType")} value={meta.mimeType} mono />
              <DetailRow label={t("object.action.size")} value={formatBytes(meta.sizeBytes)} mono />
              <DetailRow label={t("object.action.uploadedAt")} value={formatDate(meta.createdAt)} />
              <DetailRow label={t("object.action.lastUpdated")} value={formatDate(meta.updatedAt)} />
              <div className="rounded-2xl border border-border bg-white p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted">SHA-256</p>
                  <CopyButton label={t("object.action.copyChecksum")} value={meta.checksumSha256} />
                </div>
                <p className="mt-2 break-all font-mono text-[0.72rem] leading-5 text-foreground">
                  {meta.checksumSha256}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-white p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted">ETag</p>
                  <CopyButton label={t("object.action.copyEtag")} value={meta.etag} />
                </div>
                <p className="mt-2 break-all font-mono text-[0.72rem] leading-5 text-foreground">{meta.etag}</p>
              </div>
              <ObjectVersionsPanel isOpen={isOpen} objectId={objectId} />
            </Modal.Body>
            <Modal.Footer>
              <Button type="button" variant="primary" onPress={() => onOpenChange(false)}>
                {t("action.close")}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

type VersionRow = {
  id: string;
  versionNumber: number;
  sizeBytes: string;
  mimeType: string;
  etag: string;
  createdAt: string;
  createdBy: { displayName: string; username: string } | null;
};

function ObjectVersionsPanel({ objectId, isOpen }: { objectId: string; isOpen: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    void fetch(`/api/objects/${objectId}/versions`)
      .then(async (response) => {
        if (!response.ok) return [];
        const payload = (await response.json()) as { versions?: VersionRow[] };
        return payload.versions ?? [];
      })
      .then((rows) => {
        if (!cancelled) setVersions(rows);
      })
      .catch(() => {
        if (!cancelled) setVersions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, objectId]);

  async function restore(versionId: string) {
    setRestoringId(versionId);
    try {
      const response = await fetch(`/api/objects/${objectId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("object.action.failedToRestoreVersion"));
        notifyError(t("object.action.failedToRestoreVersion"), parsed.summary);
        return;
      }
      notifySuccess(t("object.action.historicalVersionRestored"));
      router.refresh();
      const listResponse = await fetch(`/api/objects/${objectId}/versions`);
      if (listResponse.ok) {
        const payload = (await listResponse.json()) as { versions?: VersionRow[] };
        setVersions(payload.versions ?? []);
      }
    } catch {
      notifyError(t("common.networkErrorRetry"));
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-widest text-muted">{t("object.action.historicalVersions")}</p>
      {loading ? (
        <div className="flex justify-center py-6">
          <Spinner size="sm" />
        </div>
      ) : null}
      {!loading && !versions.length ? (
        <p className="mt-3 text-sm text-muted">{t("object.action.noHistoricalVersions")}</p>
      ) : null}
      {!loading
        ? versions.map((version) => (
            <div
              className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 first:mt-3 first:border-t first:pt-3"
              key={version.id}
            >
              <div>
                <p className="text-sm font-semibold">v{version.versionNumber}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {formatBytes(version.sizeBytes)} · {formatDate(version.createdAt)}
                  {version.createdBy
                    ? ` · ${version.createdBy.displayName}`
                    : ""}
                </p>
              </div>
              <Button
                isDisabled={restoringId === version.id}
                size="sm"
                type="button"
                variant="secondary"
                onPress={() => void restore(version.id)}
              >
                {restoringId === version.id ? <Spinner color="current" size="sm" /> : null}
                {t("action.restore")}
              </Button>
            </div>
          ))
        : null}
    </div>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-2xl border border-border bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span className="shrink-0 text-xs font-semibold uppercase tracking-widest text-muted">{label}</span>
      <TruncatedText
        className={
          mono
            ? "w-full text-right font-mono text-sm tabular-nums text-foreground sm:max-w-[70%]"
            : "w-full text-right text-sm font-medium text-foreground sm:max-w-[70%]"
        }
        text={value}
      />
    </div>
  );
}
