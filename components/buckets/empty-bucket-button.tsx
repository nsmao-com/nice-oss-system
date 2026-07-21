"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { StatusMessage } from "@/components/ui/status-message";
import { notifyError, notifySuccess } from "@/lib/client/notify";

export function EmptyBucketButton({
  bucketId,
  objectCount,
  disabled = false,
}: {
  bucketId: string;
  objectCount: number;
  disabled?: boolean;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function emptyBucket() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/buckets/${bucketId}/empty`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        const message = payload.error || t("action.emptyFailed");
        setError(message);
        notifyError(t("action.emptyFailed"), message);
        return;
      }
      setOpen(false);
      notifySuccess(t("bucket.empty.bucketEmptied"), t("bucket.empty.movedCount", { count: objectCount }));
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : t("action.emptyFailed");
      setError(message);
      notifyError(t("action.emptyFailed"), message);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        isDisabled={disabled}
        size="sm"
        type="button"
        variant="danger"
        onPress={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        {t("bucket.empty.trigger")}
      </Button>

      <Modal isOpen={open} onOpenChange={setOpen}>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("bucket.empty.confirmTitle")}</Modal.Heading>
                <p className="mt-2 text-sm text-muted">
                  {t("bucket.empty.confirmDescription", { count: objectCount })}
                </p>
              </Modal.Header>
              <Modal.Footer>
                {error ? <StatusMessage className="mb-3 w-full" tone="error">{error}</StatusMessage> : null}
                <Button type="button" variant="ghost" onPress={() => setOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button isDisabled={pending} type="button" variant="danger" onPress={() => void emptyBucket()}>
                  {pending ? <Spinner color="current" size="sm" /> : null}
                  {t("action.confirmEmpty")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
