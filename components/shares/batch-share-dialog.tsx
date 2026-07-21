"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AppSwitch } from "@/components/ui/app-switch";
import { Field } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import {
  buildSharePayload,
  SHARE_DOWNLOAD_OPTIONS,
  SHARE_EXPIRY_OPTIONS,
} from "@/lib/client/share-form";
import { notifyError, notifySuccess } from "@/lib/client/notify";

type BatchTarget = { objectId: string; objectKey: string };

type BatchResult = {
  objectId: string;
  objectKey: string;
  ok: boolean;
  url?: string;
  error?: string;
};

export function BatchShareDialog({
  targets,
  disabled = false,
  onComplete,
}: {
  targets: BatchTarget[];
  disabled?: boolean;
  onComplete?: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [results, setResults] = useState<BatchResult[] | null>(null);
  const [label, setLabel] = useState("");
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [password, setPassword] = useState("");
  const [expiryKey, setExpiryKey] = useState("never");
  const [downloadKey, setDownloadKey] = useState("unlimited");

  function reset() {
    setError(null);
    setFieldErrors({});
    setResults(null);
    setLabel("");
    setPasswordEnabled(false);
    setPassword("");
    setExpiryKey("never");
    setDownloadKey("unlimited");
  }

  async function createBatch() {
    if (isPending || !targets.length) return;
    if (passwordEnabled && password.trim().length < 6) {
      setFieldErrors({ password: t("share.passwordMinHint") });
      setError(t("share.passwordHintLong"));
      return;
    }

    setIsPending(true);
    setError(null);
    setFieldErrors({});
    const shareBody = buildSharePayload({ label, passwordEnabled, password, expiryKey, downloadKey });
    const batchResults: BatchResult[] = [];

    for (const target of targets) {
      try {
        const response = await fetch("/api/shares", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ objectId: target.objectId, ...shareBody }),
        });
        if (!response.ok) {
          const parsed = await readApiError(response, t, t("common.createFailed"));
          batchResults.push({
            objectId: target.objectId,
            objectKey: target.objectKey,
            ok: false,
            error: parsed.summary,
          });
          continue;
        }
        const payload = (await response.json()) as { share?: { url?: string } };
        batchResults.push({
          objectId: target.objectId,
          objectKey: target.objectKey,
          ok: true,
          url: payload.share?.url,
        });
      } catch {
        batchResults.push({
          objectId: target.objectId,
          objectKey: target.objectKey,
          ok: false,
          error: t("common.networkError"),
        });
      }
    }

    setResults(batchResults);
    const okCount = batchResults.filter((item) => item.ok).length;
    if (okCount === batchResults.length) {
      notifySuccess(t("share.batch.createdLinksForObjects", { count: okCount }));
    } else if (okCount > 0) {
      notifyError(
        t("share.batch.someShareLinksFailedToCreate"),
        t("share.batch.partialSuccessRatio", { ok: okCount, total: batchResults.length }),
      );
    } else {
      notifyError(t("share.batch.batchShareCreationFailed"));
    }
    router.refresh();
    setIsPending(false);
  }

  return (
    <>
      <Button
        isDisabled={!targets.length || disabled}
        size="sm"
        type="button"
        variant="secondary"
        onPress={() => {
          reset();
          setIsOpen(true);
        }}
      >
        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
        {t("share.batch.trigger", { count: targets.length })}
      </Button>

      <Modal
        isOpen={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) {
            reset();
            onComplete?.();
          }
        }}
      >
        <Modal.Backdrop>
          <Modal.Container placement="center" size="lg">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("share.batch.modalTitle")}</Modal.Heading>
                <p className="mt-1 text-sm text-muted">
                  {t("share.batch.modalDescription", { count: targets.length })}
                </p>
              </Modal.Header>

              {results ? (
                <>
                  <Modal.Body className="flex max-h-[50vh] flex-col gap-2 overflow-auto">
                    {results.map((item) => (
                      <div className="rounded-xl border border-border bg-white px-4 py-3" key={item.objectId}>
                        <p className="truncate text-sm font-semibold">{item.objectKey}</p>
                        {item.ok ? (
                          <p className="mt-1 break-all font-mono text-xs text-muted">{item.url}</p>
                        ) : (
                          <p className="mt-1 text-xs text-danger">{item.error}</p>
                        )}
                      </div>
                    ))}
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
                      hint={t("share.batch.optionalAppliesToAllLinksInBatch")}
                      label={t("field.note")}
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
                      onPress={() => void createBatch()}
                    >
                      {isPending ? <Spinner color="current" size="sm" /> : null}
                      {t("share.batch.startCreate")}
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
