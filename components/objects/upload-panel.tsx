"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Card, Modal, ProgressBar, Spinner } from "@heroui/react";
import { Check, CloudUpload, FolderUp, MinusCircle, Square, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { ChangeEvent, DragEvent, useEffect, useRef, useState } from "react";

import { Field } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import { TruncatedText } from "@/components/ui/truncated-text";
import { readApiError, type ApiErrorTranslator } from "@/lib/client/api-error";
import { allocateUniqueObjectKey } from "@/lib/client/object-key";
import { notifyError, notifySuccess, notifyWarning } from "@/lib/client/notify";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

const DEFAULT_MULTIPART_BYTES = 8 * 1024 * 1024;
const UPLOAD_CONCURRENCY = 2;
const EXISTS_CHUNK = 100;
const CONFLICT_PREF_KEY = "nice-oss-upload-conflict-action";

type UploadStatus = "queued" | "uploading" | "done" | "error" | "skipped" | "cancelled";

type UploadItem = {
  id: string;
  name: string;
  objectKey: string;
  progress: number;
  status: UploadStatus;
  detail?: string;
};

type ConflictAction = "overwrite" | "rename" | "skip";

type ConflictRow = {
  fileId: string;
  fileName: string;
  objectKey: string;
  action: ConflictAction;
  renamedKey: string;
  reason: "server" | "batch";
  existingSizeLabel?: string;
};

type PlannedFile = {
  fileId: string;
  file: File;
  objectKey: string;
};

function readConflictPref(): ConflictAction {
  try {
    const value = sessionStorage.getItem(CONFLICT_PREF_KEY);
    if (value === "overwrite" || value === "rename" || value === "skip") return value;
  } catch {
    // ignore
  }
  return "rename";
}

function writeConflictPref(action: ConflictAction) {
  try {
    sessionStorage.setItem(CONFLICT_PREF_KEY, action);
  } catch {
    // ignore
  }
}

async function checkKeysExist(t: ApiErrorTranslator, bucketId: string, keys: string[]) {
  const results = new Map<string, { exists: boolean; sizeBytes: string | null }>();
  let versioningEnabled = false;

  for (let offset = 0; offset < keys.length; offset += EXISTS_CHUNK) {
    const chunk = keys.slice(offset, offset + EXISTS_CHUNK);
    const response = await fetch(`/api/buckets/${bucketId}/objects/exists`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keys: chunk }),
    });
    if (!response.ok) {
      const parsed = await readApiError(response, t, t("upload.failedToCheckDuplicateObjects"));
      throw new Error(parsed.summary);
    }
    const payload = (await response.json()) as {
      versioningEnabled: boolean;
      results: Array<{ objectKey: string; exists: boolean; sizeBytes: string | null }>;
    };
    versioningEnabled = Boolean(payload.versioningEnabled);
    for (const row of payload.results) {
      results.set(row.objectKey, { exists: row.exists, sizeBytes: row.sizeBytes });
    }
  }

  return { versioningEnabled, results };
}

function uploadFileSimple(
  t: ApiErrorTranslator,
  bucketId: string,
  file: File,
  objectKey: string,
  allowOverwrite: boolean,
  onProgress: (progress: number) => void,
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error(t("upload.canceled")));
      return;
    }
    const request = new XMLHttpRequest();
    const onAbort = () => {
      request.abort();
      reject(new Error(t("upload.canceled")));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    request.open("PUT", `/api/buckets/${bucketId}/objects`);
    request.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    request.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    request.setRequestHeader("X-Object-Key", encodeURIComponent(objectKey));
    if (allowOverwrite) request.setRequestHeader("X-Allow-Overwrite", "1");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new Error(t("upload.networkConnectionLost")));
    };
    request.onload = () => {
      signal.removeEventListener("abort", onAbort);
      if (request.status >= 200 && request.status < 300) {
        resolve();
        return;
      }
      try {
        const payload = JSON.parse(request.responseText) as { error?: string };
        reject(new Error(payload.error || t("upload.failed")));
      } catch {
        reject(new Error(t("upload.failed")));
      }
    };
    request.send(file);
  });
}

function uploadPart(
  t: ApiErrorTranslator,
  uploadToken: string,
  partNumber: number,
  chunk: Blob,
  onLoaded: (loaded: number) => void,
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error(t("upload.canceled")));
      return;
    }
    const request = new XMLHttpRequest();
    const onAbort = () => {
      request.abort();
      reject(new Error(t("upload.canceled")));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    request.open("PUT", `/api/multipart/${uploadToken}/parts/${partNumber}`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onLoaded(event.loaded);
    };
    request.onerror = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new Error(t("upload.multipartUploadInterrupted")));
    };
    request.onload = () => {
      signal.removeEventListener("abort", onAbort);
      if (request.status >= 200 && request.status < 300) {
        resolve();
        return;
      }
      try {
        const payload = JSON.parse(request.responseText) as { error?: string };
        reject(new Error(payload.error || t("upload.multipartUploadFailed")));
      } catch {
        reject(new Error(t("upload.multipartUploadFailed")));
      }
    };
    request.send(chunk);
  });
}

async function abortMultipart(uploadToken: string) {
  await fetch(`/api/multipart/${uploadToken}`, { method: "DELETE" }).catch(() => undefined);
}

async function uploadFileMultipart(
  t: ApiErrorTranslator,
  bucketId: string,
  file: File,
  objectKey: string,
  partSizeBytes: number,
  allowOverwrite: boolean,
  onProgress: (progress: number) => void,
  signal: AbortSignal,
) {
  const initResponse = await fetch(`/api/buckets/${bucketId}/multipart`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      objectKey,
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      partSize: partSizeBytes,
    }),
    signal,
  });
  if (!initResponse.ok) {
    const parsed = await readApiError(initResponse, t, t("upload.failedToStartMultipartUpload"));
    throw new Error(parsed.summary);
  }

  const initPayload = (await initResponse.json()) as {
    uploadToken: string;
    partSizeBytes: number;
  };
  const uploadToken = initPayload.uploadToken;
  const effectivePartSize = initPayload.partSizeBytes || partSizeBytes;
  const totalParts = Math.max(1, Math.ceil(file.size / effectivePartSize));

  try {
    for (let partNumber = 1; partNumber <= totalParts; partNumber += 1) {
      if (signal.aborted) throw new Error(t("upload.canceled"));
      const start = (partNumber - 1) * effectivePartSize;
      const end = Math.min(start + effectivePartSize, file.size);
      const chunk = file.slice(start, end);
      await uploadPart(t, uploadToken, partNumber, chunk, (loaded) => {
        const uploadedBefore = (partNumber - 1) * effectivePartSize;
        const totalUploaded = Math.min(uploadedBefore + loaded, file.size);
        onProgress(Math.round((totalUploaded / file.size) * 100));
      }, signal);
    }

    const completeResponse = await fetch(`/api/multipart/${uploadToken}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowOverwrite }),
      signal,
    });
    if (!completeResponse.ok) {
      const parsed = await readApiError(completeResponse, t, t("upload.failedToMergeParts"));
      throw new Error(parsed.summary);
    }
    onProgress(100);
  } catch (error) {
    await abortMultipart(uploadToken);
    throw error;
  }
}

async function uploadFile(
  t: ApiErrorTranslator,
  bucketId: string,
  file: File,
  objectKey: string,
  allowOverwrite: boolean,
  options: { thresholdBytes: number; partSizeBytes: number },
  onProgress: (progress: number) => void,
  signal: AbortSignal,
) {
  if (file.size >= options.thresholdBytes) {
    await uploadFileMultipart(
      t,
      bucketId,
      file,
      objectKey,
      options.partSizeBytes,
      allowOverwrite,
      onProgress,
      signal,
    );
    return;
  }
  await uploadFileSimple(t, bucketId, file, objectKey, allowOverwrite, onProgress, signal);
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  shouldStop: () => boolean,
) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      if (shouldStop()) return;
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      await worker(items[index], index);
    }
  });
  await Promise.all(runners);
}

export function UploadPanel({
  bucketId,
  disabled = false,
  multipartThresholdBytes = DEFAULT_MULTIPART_BYTES,
  multipartPartSizeBytes = DEFAULT_MULTIPART_BYTES,
}: {
  bucketId: string;
  disabled?: boolean;
  multipartThresholdBytes?: number;
  multipartPartSizeBytes?: number;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [prefix, setPrefix] = useState("");
  const [dragging, setDragging] = useState(false);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<PlannedFile[] | null>(null);
  const [conflicts, setConflicts] = useState<ConflictRow[]>([]);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [versioningEnabled, setVersioningEnabled] = useState(false);
  const [defaultAction, setDefaultAction] = useState<ConflictAction>("rename");

  useEffect(() => {
    setDefaultAction(readConflictPref());
  }, []);

  function buildObjectKey(fileName: string) {
    const normalizedPrefix = prefix.trim().replace(/^\/+|\/+$/g, "");
    return normalizedPrefix ? `${normalizedPrefix}/${fileName}` : fileName;
  }

  async function runUploads(
    plan: PlannedFile[],
    resolutions: Map<string, { objectKey: string; allowOverwrite: boolean; skip?: boolean }>,
  ) {
    const controller = new AbortController();
    abortRef.current = controller;

    const initialItems: UploadItem[] = plan.map((entry) => {
      const resolution = resolutions.get(entry.fileId);
      if (resolution?.skip) {
        return {
          id: entry.fileId,
          name: entry.file.name,
          objectKey: resolution.objectKey,
          progress: 0,
          status: "skipped",
          detail: t("upload.skipped"),
        };
      }
      return {
        id: entry.fileId,
        name: entry.file.name,
        objectKey: resolution?.objectKey || entry.objectKey,
        progress: 0,
        status: "queued",
      };
    });
    setItems(initialItems);
    setBusy(true);

    const uploadable = plan.filter((entry) => !resolutions.get(entry.fileId)?.skip);
    let successCount = 0;
    let failCount = 0;
    let cancelCount = 0;
    const skipCount = plan.length - uploadable.length;

    await runPool(
      uploadable,
      UPLOAD_CONCURRENCY,
      async (entry) => {
        if (controller.signal.aborted) {
          cancelCount += 1;
          setItems((current) =>
            current.map((item) =>
              item.id === entry.fileId
                ? { ...item, status: "cancelled", detail: t("upload.canceled"), progress: 0 }
                : item,
            ),
          );
          return;
        }

        const resolution = resolutions.get(entry.fileId)!;
        setItems((current) =>
          current.map((item) =>
            item.id === entry.fileId
              ? {
                  ...item,
                  status: "uploading",
                  objectKey: resolution.objectKey,
                  detail: undefined,
                }
              : item,
          ),
        );

        try {
          if (entry.file.size <= 0) {
            throw new Error(t("upload.emptyFileSkipped"));
          }
          await uploadFile(
            t,
            bucketId,
            entry.file,
            resolution.objectKey,
            resolution.allowOverwrite,
            {
              thresholdBytes: multipartThresholdBytes,
              partSizeBytes: multipartPartSizeBytes,
            },
            (progress) => {
              setItems((current) =>
                current.map((item) => (item.id === entry.fileId ? { ...item, progress } : item)),
              );
            },
            controller.signal,
          );
          successCount += 1;
          setItems((current) =>
            current.map((item) =>
              item.id === entry.fileId ? { ...item, progress: 100, status: "done" } : item,
            ),
          );
        } catch (uploadError) {
          const message = uploadError instanceof Error ? uploadError.message : t("upload.failed");
          if (message === t("upload.canceled") || controller.signal.aborted) {
            cancelCount += 1;
            setItems((current) =>
              current.map((item) =>
                item.id === entry.fileId
                  ? { ...item, status: "cancelled", detail: t("upload.canceled") }
                  : item,
              ),
            );
            return;
          }
          failCount += 1;
          setItems((current) =>
            current.map((item) =>
              item.id === entry.fileId ? { ...item, status: "error", detail: message } : item,
            ),
          );
        }
      },
      () => controller.signal.aborted,
    );

    // Mark remaining queued as cancelled if abort happened mid-flight.
    if (controller.signal.aborted) {
      setItems((current) =>
        current.map((item) =>
          item.status === "queued" || item.status === "uploading"
            ? { ...item, status: "cancelled", detail: t("upload.canceled"), progress: 0 }
            : item,
        ),
      );
    }

    setBusy(false);
    abortRef.current = null;

    if (successCount > 0 && failCount === 0 && cancelCount === 0) {
      notifySuccess(
        skipCount
          ? t("upload.uploadedFilesCountWithSkipped", { count: successCount, skipped: skipCount })
          : t("upload.uploadedFilesCount", { count: successCount }),
      );
    } else if (successCount > 0) {
      let summary = t("upload.resultSuccessCount", { count: successCount });
      if (failCount) summary += t("upload.resultFailedSuffix", { count: failCount });
      if (skipCount) summary += t("upload.resultSkippedSuffix", { count: skipCount });
      if (cancelCount) summary += t("upload.resultCancelledSuffix", { count: cancelCount });
      notifyWarning(summary);
    } else if (cancelCount > 0 && failCount === 0) {
      notifyWarning(t("upload.uploadCanceled"));
    } else if (failCount > 0) {
      notifyError(t("upload.failed"), t("upload.filesFailedToUploadCount", { count: failCount }));
    } else if (skipCount > 0) {
      notifyWarning(t("upload.allSkipped"));
    }

    if (successCount > 0) router.refresh();
  }

  async function enqueue(files: File[]) {
    if (!files.length || busy || disabled || checking) return;

    const usable = files.filter((file) => file.size > 0);
    const emptyCount = files.length - usable.length;
    if (!usable.length) {
      notifyWarning(t("upload.allSelectedFilesAreEmptyAndWereIgnored"));
      return;
    }
    if (emptyCount > 0) {
      notifyWarning(t("upload.emptyFilesIgnoredCount", { count: emptyCount }));
    }

    setChecking(true);
    try {
      const plan: PlannedFile[] = usable.map((file, index) => ({
        fileId: `${index}:${file.name}:${file.size}:${file.lastModified}`,
        file,
        objectKey: buildObjectKey(file.name),
      }));

      const uniqueKeys = [...new Set(plan.map((item) => item.objectKey))];
      const { versioningEnabled: versioning, results } = await checkKeysExist(t, bucketId, uniqueKeys);
      setVersioningEnabled(versioning);

      const taken = new Set(uniqueKeys);
      const conflictRows: ConflictRow[] = [];
      const seenInBatch = new Set<string>();
      const pref = readConflictPref();
      setDefaultAction(pref);

      for (const item of plan) {
        const serverHit = results.get(item.objectKey)?.exists;
        const batchHit = seenInBatch.has(item.objectKey);
        seenInBatch.add(item.objectKey);
        if (!serverHit && !batchHit) continue;

        const renamedKey = allocateUniqueObjectKey(item.objectKey, taken);
        taken.add(renamedKey);
        const sizeBytes = results.get(item.objectKey)?.sizeBytes;
        conflictRows.push({
          fileId: item.fileId,
          fileName: item.file.name,
          objectKey: item.objectKey,
          action: pref,
          renamedKey,
          reason: batchHit && !serverHit ? "batch" : "server",
          existingSizeLabel: sizeBytes ? formatBytes(BigInt(sizeBytes)) : undefined,
        });
      }

      if (!conflictRows.length) {
        const resolutions = new Map(
          plan.map((item) => [item.fileId, { objectKey: item.objectKey, allowOverwrite: false }]),
        );
        await runUploads(plan, resolutions);
        return;
      }

      setPendingPlan(plan);
      setConflicts(conflictRows);
      setConflictOpen(true);
    } catch (error) {
      notifyError(t("upload.cannotCheckDuplicateFiles"), error instanceof Error ? error.message : t("upload.pleaseTryAgainLater"));
    } finally {
      setChecking(false);
    }
  }

  function applyConflictAction(action: ConflictAction) {
    writeConflictPref(action);
    setDefaultAction(action);
    setConflicts((current) => {
      const taken = new Set(current.map((row) => row.objectKey));
      return current.map((row) => {
        if (action === "rename") {
          const renamedKey = allocateUniqueObjectKey(row.objectKey, taken);
          taken.add(renamedKey);
          return { ...row, action, renamedKey };
        }
        return { ...row, action };
      });
    });
  }

  async function confirmConflicts() {
    if (!pendingPlan?.length) return;
    writeConflictPref(defaultAction);
    const resolutions = new Map<string, { objectKey: string; allowOverwrite: boolean; skip?: boolean }>();

    for (const item of pendingPlan) {
      const conflict = conflicts.find((row) => row.fileId === item.fileId);
      if (!conflict) {
        resolutions.set(item.fileId, { objectKey: item.objectKey, allowOverwrite: false });
        continue;
      }
      if (conflict.action === "skip") {
        resolutions.set(item.fileId, { objectKey: conflict.objectKey, allowOverwrite: false, skip: true });
        continue;
      }
      if (conflict.action === "rename") {
        resolutions.set(item.fileId, { objectKey: conflict.renamedKey, allowOverwrite: false });
        continue;
      }
      resolutions.set(item.fileId, { objectKey: conflict.objectKey, allowOverwrite: true });
    }

    const plan = pendingPlan;
    setConflictOpen(false);
    setPendingPlan(null);
    setConflicts([]);
    await runUploads(plan, resolutions);
  }

  function cancelUploads() {
    abortRef.current?.abort();
  }

  function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    void enqueue(Array.from(event.target.files ?? []));
    event.target.value = "";
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void enqueue(Array.from(event.dataTransfer.files));
  }

  return (
    <>
      <Card className="w-full overflow-hidden border border-border shadow-sm" variant="secondary">
        <Card.Header className="flex flex-col justify-between gap-4 border-b border-border bg-white px-5 py-5 sm:flex-row sm:items-end sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">Stream upload</p>
            <Card.Title className="mt-1">{t("upload.uploadObjects")}</Card.Title>
            <p className="mt-1 text-sm text-muted">
              {t("upload.panelDescription", {
                concurrency: UPLOAD_CONCURRENCY,
                mb: Math.round(multipartThresholdBytes / (1024 * 1024)),
              })}
            </p>
          </div>
          <Field
            className="h-10"
            label={t("upload.uploadFolder")}
            hint={t("field.optional")}
            onChange={(event) => setPrefix(event.target.value)}
            placeholder={t("upload.eG2026Contracts")}
            value={prefix}
            wrapperClassName="w-full sm:w-72"
          />
        </Card.Header>
        <Card.Content className="p-5 sm:p-6">
          <div
            className={cn(
              "flex min-h-52 flex-col items-center justify-center rounded-3xl border border-dashed px-5 py-10 text-center transition-colors",
              dragging ? "border-accent bg-accent/5 shadow-inner" : "border-border bg-white",
              disabled && "cursor-not-allowed opacity-55",
            )}
            onDragEnter={(event) => {
              event.preventDefault();
              if (!disabled) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={drop}
          >
            <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-accent text-accent-foreground shadow-sm">
              {busy || checking ? (
                <Spinner color="current" size="md" />
              ) : (
                <CloudUpload className="h-7 w-7" aria-hidden="true" />
              )}
            </span>
            <p className="text-lg font-bold text-foreground">{t("upload.dragHere")}</p>
            <p className="mt-2 max-w-md text-sm leading-6 text-muted">{t("upload.dragHint")}</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Button
                isDisabled={disabled || busy || checking}
                onPress={() => inputRef.current?.click()}
                type="button"
                variant="primary"
              >
                <FolderUp className="h-4 w-4" aria-hidden="true" />
                {checking ? t("upload.checkingDuplicates") : t("upload.chooseFiles")}
              </Button>
              {busy ? (
                <Button type="button" variant="danger-soft" onPress={cancelUploads}>
                  <Square className="h-4 w-4" aria-hidden="true" />
                  {t("upload.cancelUpload")}
                </Button>
              ) : null}
            </div>
            <input className="sr-only" multiple onChange={chooseFiles} ref={inputRef} type="file" />
          </div>

          {items.length ? (
            <div className="mt-5 flex flex-col gap-2">
              {items.map((item) => (
                <div className="rounded-xl border border-border bg-white px-4 py-3" key={item.id}>
                  <div className="flex items-center">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{item.name}</p>
                      {item.objectKey !== item.name ? (
                        <p className="mt-0.5 truncate text-xs text-muted">{item.objectKey}</p>
                      ) : null}
                    </div>
                    <span className="ml-3 flex items-center gap-1 text-xs text-muted">
                      {item.status === "done" ? (
                        <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                      ) : null}
                      {item.status === "error" ? (
                        <XCircle className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                      ) : null}
                      {item.status === "skipped" || item.status === "cancelled" ? (
                        <MinusCircle className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      ) : null}
                      {item.status === "error" || item.status === "skipped" || item.status === "cancelled"
                        ? item.detail
                        : `${item.progress}%`}
                    </span>
                  </div>
                  {item.status === "uploading" || item.status === "queued" || item.status === "done" ? (
                    <ProgressBar aria-label={t("upload.progressAria", { name: item.name })} className="mt-2" value={item.progress}>
                      <ProgressBar.Track className="h-1.5 overflow-hidden rounded-full bg-default">
                        <ProgressBar.Fill className="h-full rounded-full bg-accent" />
                      </ProgressBar.Track>
                    </ProgressBar>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </Card.Content>
      </Card>

      <Modal
        isOpen={conflictOpen}
        onOpenChange={(open) => {
          setConflictOpen(open);
          if (!open) {
            setPendingPlan(null);
            setConflicts([]);
          }
        }}
      >
        <Modal.Backdrop>
          <Modal.Container placement="center" size="lg">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("upload.conflictTitle")}</Modal.Heading>
                <p className="mt-2 text-sm text-muted">
                  {t("upload.conflictDescription", { count: conflicts.length })}
                  {versioningEnabled ? t("upload.versioningIsEnabledForThisBucketOverwritesKeepHi") : ""}
                </p>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-3">
                <div className="flex flex-wrap">
                  <Button size="sm" type="button" variant="secondary" onPress={() => applyConflictAction("overwrite")}>
                    {t("upload.overwriteAll")}
                  </Button>
                  <Button size="sm" type="button" variant="secondary" onPress={() => applyConflictAction("rename")}>
                    {t("upload.renameAll")}
                  </Button>
                  <Button size="sm" type="button" variant="ghost" onPress={() => applyConflictAction("skip")}>
                    {t("upload.skipAll")}
                  </Button>
                </div>

                <div className="max-h-[50vh] space-y-3 overflow-auto pr-1">
                  {conflicts.map((row) => (
                    <div className="rounded-2xl border border-border bg-white px-4 py-3" key={row.fileId}>
                      <TruncatedText className="text-sm font-semibold text-foreground" text={row.objectKey} />
                      <p className="mt-1 text-xs text-muted">
                        {row.reason === "batch"
                          ? t("upload.duplicateNamesInThisSelection")
                          : row.existingSizeLabel
                            ? t("upload.existingWithSize", { size: row.existingSizeLabel })
                            : t("upload.alreadyExistsInStorage")}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(
                          [
                            { id: "overwrite", label: t("upload.overwrite") },
                            { id: "rename", label: t("upload.rename") },
                            { id: "skip", label: t("upload.skip") },
                          ] as const
                        ).map((option) => (
                          <Button
                            key={option.id}
                            size="sm"
                            type="button"
                            variant={row.action === option.id ? "primary" : "secondary"}
                            onPress={() => {
                              setDefaultAction(option.id);
                              writeConflictPref(option.id);
                              setConflicts((current) =>
                                current.map((item) =>
                                  item.fileId === row.fileId ? { ...item, action: option.id } : item,
                                ),
                              );
                            }}
                          >
                            {option.label}
                          </Button>
                        ))}
                      </div>
                      {row.action === "rename" ? (
                        <p className="mt-2 text-xs text-muted">
                          {t("upload.willSaveAs")}{" "}
                          <span className="font-medium text-foreground">{row.renamedKey}</span>
                        </p>
                      ) : null}
                      {row.action === "overwrite" ? (
                        <p className="mt-2 text-xs text-danger">{t("upload.willReplaceExisting")}</p>
                      ) : null}
                    </div>
                  ))}
                </div>

                <StatusMessage tone="warning">
                  {t("upload.defaultPolicyRemembered", {
                    policy:
                      defaultAction === "overwrite"
                        ? t("upload.overwrite")
                        : defaultAction === "rename"
                          ? t("upload.rename")
                          : t("upload.skip"),
                  })}
                </StatusMessage>
              </Modal.Body>
              <Modal.Footer>
                <Button
                  type="button"
                  variant="ghost"
                  onPress={() => {
                    setConflictOpen(false);
                    setPendingPlan(null);
                    setConflicts([]);
                  }}
                >
                  {t("common.cancel")}
                </Button>
                <Button type="button" variant="primary" onPress={() => void confirmConflicts()}>
                  {t("action.continueUpload")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
