"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Archive, RotateCcw, Settings2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { SoftTooltip } from "@/components/ui/soft-tooltip";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { cn } from "@/lib/utils";

export function BucketActions({
  bucketId,
  status,
  bucketName,
  compact = false,
  showSettings = false,
  allowDelete = true,
  className,
}: {
  bucketId: string;
  status: "ACTIVE" | "ARCHIVED";
  bucketName?: string;
  compact?: boolean;
  showSettings?: boolean;
  allowDelete?: boolean;
  className?: string;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [pending, setPending] = useState<"archive" | "restore" | "delete" | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const size = compact ? "sm" : "md";

  async function setStatus(next: "ACTIVE" | "ARCHIVED") {
    if (pending) return;
    setError(null);
    setPending(next === "ARCHIVED" ? "archive" : "restore");
    try {
      const response = await fetch(`/api/buckets/${bucketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!response.ok) {
        const parsed = await readApiError(
          response,
          next === "ARCHIVED" ? t("action.archiveFailed") : t("action.restoreFailed"),
        );
        setError(parsed.summary);
        notifyError(next === "ARCHIVED" ? t("action.archiveFailed") : t("action.restoreFailed"), parsed.summary);
        return;
      }
      notifySuccess(
        next === "ARCHIVED" ? t("bucket.action.bucketArchived") : t("bucket.action.bucketRestored"),
        next === "ARCHIVED" ? t("bucket.action.relatedShareLinksWereDisabled") : undefined,
      );
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setPending(null);
    }
  }

  async function deleteBucket() {
    if (pending) return;
    setError(null);
    setPending("delete");
    try {
      const response = await fetch(`/api/buckets/${bucketId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.deleteFailed"));
        setError(parsed.summary);
        notifyError(t("common.deleteFailed"), parsed.summary);
        return;
      }
      setDeleteOpen(false);
      notifySuccess(t("bucket.action.bucketDeleted"));
      router.push("/buckets");
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <div className={cn("flex flex-wrap items-center justify-end gap-2", className)}>
        {showSettings ? (
          <SoftTooltip content={t("bucket.action.bucketSettings")} placement="top">
            <Button
              size={size}
              type="button"
              variant="secondary"
              onPress={() => router.push(`/buckets/${bucketId}/settings`)}
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              {compact ? null : t("common.settings")}
            </Button>
          </SoftTooltip>
        ) : null}

        {status === "ARCHIVED" ? (
          <Button
            isDisabled={Boolean(pending)}
            size={size}
            type="button"
            variant="secondary"
            onPress={() => void setStatus("ACTIVE")}
          >
            {pending === "restore" ? (
              <Spinner color="current" size="sm" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t("action.restore")}
          </Button>
        ) : (
          <Button
            isDisabled={Boolean(pending)}
            size={size}
            type="button"
            variant="secondary"
            onPress={() => void setStatus("ARCHIVED")}
          >
            {pending === "archive" ? (
              <Spinner color="current" size="sm" />
            ) : (
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t("action.archive")}
          </Button>
        )}

        {allowDelete ? (
          <Button
            isDisabled={Boolean(pending)}
            size={size}
            type="button"
            variant="danger-soft"
            onPress={() => {
              setError(null);
              setDeleteOpen(true);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t("action.delete")}
          </Button>
        ) : null}
      </div>

      <Modal isOpen={deleteOpen} onOpenChange={setDeleteOpen}>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("bucket.action.deleteBucketTitle")}</Modal.Heading>
                <p className="mt-2 text-sm text-muted">
                  {t("bucket.action.deleteBucketIntro")}
                  {bucketName ? (
                    <>
                      {" "}
                      <span className="font-semibold text-foreground">{bucketName}</span>
                    </>
                  ) : (
                    t("bucket.action.thisBucket")
                  )}
                  {t("bucket.action.deleteBucketSuffix")}
                </p>
              </Modal.Header>
              <Modal.Body>
                {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setDeleteOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button
                  isDisabled={Boolean(pending)}
                  type="button"
                  variant="danger"
                  onPress={() => void deleteBucket()}
                >
                  {pending === "delete" ? <Spinner color="current" size="sm" /> : null}
                  {t("bucket.action.confirmDelete")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
