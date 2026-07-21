"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { FolderTree } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AppSwitch } from "@/components/ui/app-switch";
import { Field } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { ShareQrDialog } from "@/components/shares/share-qr-dialog";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import {
  buildSharePayload,
  SHARE_DOWNLOAD_OPTIONS,
  SHARE_EXPIRY_OPTIONS,
} from "@/lib/client/share-form";
import { notifyError, notifySuccess } from "@/lib/client/notify";

export function PrefixShareDialog({
  bucketId,
  prefix,
  disabled = false,
}: {
  bucketId: string;
  prefix: string;
  disabled?: boolean;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [password, setPassword] = useState("");
  const [expiryKey, setExpiryKey] = useState("never");
  const [downloadKey, setDownloadKey] = useState("unlimited");

  const displayPrefix = prefix || t("share.prefix.root");

  function reset() {
    setError(null);
    setFieldErrors({});
    setCreatedUrl(null);
    setLabel("");
    setPasswordEnabled(false);
    setPassword("");
    setExpiryKey("never");
    setDownloadKey("unlimited");
  }

  async function createShare() {
    if (isPending) return;
    if (passwordEnabled && password.trim().length < 6) {
      setFieldErrors({ password: t("share.passwordMinHint") });
      setError(t("share.passwordHintLong"));
      return;
    }

    setIsPending(true);
    setError(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shareType: "PREFIX",
          bucketId,
          prefix,
          ...buildSharePayload({ label, passwordEnabled, password, expiryKey, downloadKey }),
        }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("share.prefix.failedToCreateDirectoryShare"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("share.prefix.failedToCreateDirectoryShare"), parsed.summary);
        return;
      }
      const payload = (await response.json()) as { share?: { url?: string } };
      setCreatedUrl(payload.share?.url ?? null);
      notifySuccess(t("share.prefix.directoryShareCreated"));
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setIsPending(false);
    }
  }

  return (
    <>
      <Button
        isDisabled={disabled}
        size="sm"
        type="button"
        variant="secondary"
        onPress={() => {
          reset();
          setIsOpen(true);
        }}
      >
        <FolderTree className="h-3.5 w-3.5" aria-hidden="true" />
        {t("share.prefix.shareCurrentDirectory")}
      </Button>

      <Modal
        isOpen={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) reset();
        }}
      >
        <Modal.Backdrop>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("share.prefix.modalTitle")}</Modal.Heading>
                <p className="mt-1 text-sm text-muted">{t("share.prefix.prefixLabel", { prefix: displayPrefix })}</p>
              </Modal.Header>

              {createdUrl ? (
                <>
                  <Modal.Body className="flex flex-col gap-3">
                    <p className="break-all rounded-2xl border border-border bg-white p-4 font-mono text-sm">
                      {createdUrl}
                    </p>
                    <ShareQrDialog compact url={createdUrl} />
                  </Modal.Body>
                  <Modal.Footer>
                    <Button type="button" variant="primary" onPress={() => setIsOpen(false)}>
                      {t("common.done")}
                    </Button>
                  </Modal.Footer>
                </>
              ) : (
                <>
                  <Modal.Body className="flex flex-col gap-4">
                    <Field
                      error={fieldErrors.label}
                      label={t("field.note")}
                      hint={t("field.optional")}
                      name="label"
                      value={label}
                      onChange={(event) => setLabel(event.target.value)}
                    />
                    <div className="rounded-2xl border border-border bg-white px-4 py-3">
                      <AppSwitch
                        isSelected={passwordEnabled}
                        label={t("share.passwordProtection")}
                        onChange={setPasswordEnabled}
                      />
                      {passwordEnabled ? (
                        <div className="mt-3">
                          <Field
                            error={fieldErrors.password}
                            label={t("field.sharePassword")}
                            name="password"
                            type="password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                          />
                        </div>
                      ) : null}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <SelectField
                        label={t("field.expiry")}
                        options={[...SHARE_EXPIRY_OPTIONS]}
                        selectedKey={expiryKey}
                        onSelectionChange={setExpiryKey}
                      />
                      <SelectField
                        label={t("field.downloadLimit")}
                        options={[...SHARE_DOWNLOAD_OPTIONS]}
                        selectedKey={downloadKey}
                        onSelectionChange={setDownloadKey}
                      />
                    </div>
                    {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
                  </Modal.Body>
                  <Modal.Footer>
                    <Button type="button" variant="ghost" onPress={() => setIsOpen(false)}>
                      {t("common.cancel")}
                    </Button>
                    <Button
                      isDisabled={isPending}
                      type="button"
                      variant="primary"
                      onPress={() => void createShare()}
                    >
                      {isPending ? <Spinner color="current" size="sm" /> : null}
                      {t("share.prefix.generate")}
                    </Button>
                  </Modal.Footer>
                </>
              )}
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
