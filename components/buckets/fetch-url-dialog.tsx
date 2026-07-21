"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Link as LinkIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { Field } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { allocateUniqueObjectKey, guessFileNameFromUrl } from "@/lib/client/object-key";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { formatBytes } from "@/lib/format";

type ConflictChoice = "overwrite" | "rename" | null;

export function FetchUrlDialog({
  bucketId,
  currentPrefix,
  disabled = false,
}: {
  bucketId: string;
  currentPrefix: string;
  disabled?: boolean;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [objectKey, setObjectKey] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [conflict, setConflict] = useState<{
    objectKey: string;
    sizeLabel?: string;
    versioningEnabled: boolean;
  } | null>(null);
  const [choice, setChoice] = useState<ConflictChoice>(null);

  const resolvedKeyPreview = useMemo(() => {
    const custom = objectKey.trim();
    if (custom) return custom;
    const name = url.trim() ? guessFileNameFromUrl(url.trim()) : "remote-file";
    return `${currentPrefix || ""}${name}`;
  }, [objectKey, url, currentPrefix]);

  function reset() {
    setUrl("");
    setObjectKey("");
    setError(null);
    setFieldErrors({});
    setConflict(null);
    setChoice(null);
  }

  async function submit(finalKey: string, allowOverwrite: boolean) {
    const params = new URLSearchParams();
    if (currentPrefix) params.set("prefix", currentPrefix);
    const qs = params.toString();
    const response = await fetch(`/api/buckets/${bucketId}/objects/fetch-url${qs ? `?${qs}` : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        objectKey: finalKey,
        allowOverwrite,
      }),
    });
    if (!response.ok) {
      const parsed = await readApiError(response, t, t("fetchUrl.fetchFailed"));
      setFieldErrors(parsed.fieldErrors);
      setError(parsed.summary);
      notifyError(t("fetchUrl.fetchFailed"), parsed.summary);
      return false;
    }
    notifySuccess(t("fetchUrl.fetchedFromUrlAndSaved"));
    setIsOpen(false);
    reset();
    router.refresh();
    return true;
  }

  async function fetchUrl() {
    if (pending) return;
    setPending(true);
    setError(null);
    setFieldErrors({});

    try {
      if (!url.trim()) {
        setFieldErrors({ url: t("fetchUrl.enterRemoteUrl") });
        setError(t("fetchUrl.enterRemoteUrl"));
        return;
      }

      // If user already chose after conflict prompt, execute directly.
      if (conflict && choice) {
        const key =
          choice === "rename"
            ? allocateUniqueObjectKey(conflict.objectKey, new Set([conflict.objectKey]))
            : conflict.objectKey;
        await submit(key, choice === "overwrite");
        return;
      }

      // Check conflict BEFORE downloading remote bytes (saves bandwidth).
      const key = objectKey.trim() || resolvedKeyPreview;
      const existsResponse = await fetch(`/api/buckets/${bucketId}/objects/exists`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keys: [key] }),
      });
      if (!existsResponse.ok) {
        const parsed = await readApiError(existsResponse, t, t("fetchUrl.duplicateCheckFailed"));
        setError(parsed.summary);
        notifyError(t("fetchUrl.duplicateCheckFailed"), parsed.summary);
        return;
      }
      const existsPayload = (await existsResponse.json()) as {
        versioningEnabled: boolean;
        results: Array<{ objectKey: string; exists: boolean; sizeBytes: string | null }>;
      };
      const hit = existsPayload.results[0];
      if (hit?.exists && !existsPayload.versioningEnabled) {
        setConflict({
          objectKey: key,
          versioningEnabled: existsPayload.versioningEnabled,
          sizeLabel: hit.sizeBytes ? formatBytes(BigInt(hit.sizeBytes)) : undefined,
        });
        setChoice("rename");
        setError(null);
        return;
      }

      await submit(key, Boolean(hit?.exists && existsPayload.versioningEnabled));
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
        isDisabled={disabled}
        size="sm"
        type="button"
        variant="secondary"
        onPress={() => {
          reset();
          setIsOpen(true);
        }}
      >
        <LinkIcon className="h-3.5 w-3.5" aria-hidden="true" />
        {t("fetchUrl.menuLabel")}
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
                <Modal.Heading>{t("fetchUrl.modalTitle")}</Modal.Heading>
                <p className="mt-1 text-sm text-muted">{t("fetchUrl.modalDescription")}</p>
              </Modal.Header>
              <Modal.Body className="space-y-3">
                <Field
                  description={t("fetchUrl.enterADirectHttpSDownloadUrl")}
                  error={fieldErrors.url}
                  examples={[
                    {
                      label: t("fetchUrl.samplePdf"),
                      value: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
                    },
                    { label: t("fetchUrl.sampleImage"), value: "https://httpbin.org/image/png" },
                  ]}
                  label={t("fetchUrl.remoteUrl")}
                  name="url"
                  placeholder="https://example.com/file.zip"
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setConflict(null);
                    setChoice(null);
                  }}
                />
                <Field
                  description={t("fetchUrl.optionalDefaultsToFilenameFromUrl")}
                  error={fieldErrors.objectKey}
                  examples={[
                    {
                      label: t("fetchUrl.keepFilename"),
                      value: currentPrefix ? `${currentPrefix}remote-file.pdf` : "remote-file.pdf",
                    },
                    {
                      label: t("fetchUrl.customName"),
                      value: currentPrefix ? `${currentPrefix}imported/demo.pdf` : "imported/demo.pdf",
                    },
                  ]}
                  hint={t("fetchUrl.pathPreview", { path: resolvedKeyPreview })}
                  label={t("fetchUrl.objectPathOptional")}
                  name="objectKey"
                  placeholder={t("fetchUrl.optionalBlankForAutoName")}
                  value={objectKey}
                  onChange={(event) => {
                    setObjectKey(event.target.value);
                    setConflict(null);
                    setChoice(null);
                  }}
                />

                {conflict ? (
                  <div className="rounded-2xl border border-border bg-white px-4 py-3">
                    <p className="text-sm font-semibold text-foreground">{t("fetchUrl.pathExistsTitle")}</p>
                    <p className="mt-1 break-all text-xs text-muted">
                      {conflict.objectKey}
                      {conflict.sizeLabel ? t("fetchUrl.pathExistsSize", { size: conflict.sizeLabel }) : ""}
                    </p>
                    <p className="mt-2 text-xs text-muted">{t("fetchUrl.pathExistsHint")}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        type="button"
                        variant={choice === "overwrite" ? "primary" : "secondary"}
                        onPress={() => setChoice("overwrite")}
                      >
                        {t("upload.overwrite")}
                      </Button>
                      <Button
                        size="sm"
                        type="button"
                        variant={choice === "rename" ? "primary" : "secondary"}
                        onPress={() => setChoice("rename")}
                      >
                        {t("upload.rename")}
                      </Button>
                    </div>
                    {choice === "rename" ? (
                      <p className="mt-2 text-xs text-muted">
                        {t("fetchUrl.willSaveAs")}{" "}
                        <span className="font-medium text-foreground">
                          {allocateUniqueObjectKey(conflict.objectKey, new Set([conflict.objectKey]))}
                        </span>
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setIsOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button
                  isDisabled={pending || (Boolean(conflict) && !choice)}
                  type="button"
                  variant="primary"
                  onPress={() => void fetchUrl()}
                >
                  {pending ? <Spinner color="current" size="sm" /> : null}
                  {conflict ? t("fetchUrl.confirmAndFetch") : t("fetchUrl.startFetch")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
