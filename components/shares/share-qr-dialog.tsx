"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal } from "@heroui/react";
import { QrCode } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

import { StatusMessage } from "@/components/ui/status-message";

export function ShareQrDialog({
  url,
  triggerLabel,
  compact = false,
  isIconOnly = false,
  showTrigger = true,
  isOpen: controlledOpen,
  onOpenChange,
}: {
  url: string | null;
  triggerLabel?: string;
  compact?: boolean;
  isIconOnly?: boolean;
  showTrigger?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const resolvedTriggerLabel = triggerLabel ?? t("share.qr.qrCode");
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = controlledOpen ?? uncontrolledOpen;
  const setIsOpen = onOpenChange ?? setUncontrolledOpen;
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !url) return;
    let cancelled = false;
    setError(null);
    setDataUrl(null);
    void QRCode.toDataURL(url, { width: 280, margin: 2 })
      .then((value) => {
        if (!cancelled) setDataUrl(value);
      })
      .catch(() => {
        if (!cancelled) setError(t("share.qr.failedToGenerateQrCode"));
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, t, url]);

  if (!url) return null;

  return (
    <>
      {showTrigger ? (
        <Button
          aria-label={t("share.qr.shareQrCode")}
          isIconOnly={isIconOnly}
          size={compact || isIconOnly ? "sm" : "md"}
          type="button"
          variant="secondary"
          onPress={() => setIsOpen(true)}
        >
          <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
          {isIconOnly ? null : resolvedTriggerLabel}
        </Button>
      ) : null}

      <Modal isOpen={isOpen} onOpenChange={setIsOpen}>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="sm">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("share.qr.shareQrCode")}</Modal.Heading>
                <p className="mt-1 break-all text-xs text-muted">{url}</p>
              </Modal.Header>
              <Modal.Body className="flex flex-col items-center gap-3">
                {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
                {dataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt={t("share.qr.shareLinkQrCode")} className="rounded-xl border border-border" src={dataUrl} />
                ) : (
                  <p className="py-8 text-sm text-muted">{t("share.qr.generating")}</p>
                )}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="primary" onPress={() => setIsOpen(false)}>
                  {t("action.close")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
