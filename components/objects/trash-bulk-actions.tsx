"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { StatusMessage } from "@/components/ui/status-message";
import { readApiError } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";

export function TrashBulkActions({
  total,
  disabled = false,
}: {
  total: number;
  disabled?: boolean;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function purgeAll() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/trash/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.emptyFailed"));
        setError(parsed.summary);
        notifyError(t("action.emptyFailed"), parsed.summary);
        return;
      }
      const payload = (await response.json()) as { purged?: number };
      setOpen(false);
      notifySuccess(t("trash.purgedCount", { count: payload.purged ?? 0 }));
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        isDisabled={disabled || total === 0}
        size="sm"
        type="button"
        variant="danger"
        onPress={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        {t("trash.emptyTrash")}
      </Button>

      <Modal isOpen={open} onOpenChange={setOpen}>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("trash.emptyTrashTitle")}</Modal.Heading>
                <p className="mt-2 text-sm text-muted">
                  {t("trash.emptyTrashDescription", { total })}
                </p>
              </Modal.Header>
              <Modal.Body>
                {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button
                  isDisabled={pending}
                  type="button"
                  variant="danger"
                  onPress={() => void purgeAll()}
                >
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
