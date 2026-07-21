"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Eye, FileArchive, FileText, Folder } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { StatusMessage } from "@/components/ui/status-message";
import { TruncatedText } from "@/components/ui/truncated-text";
import { triggerDownload } from "@/lib/client/download";
import {
  objectPreviewMetaUrl,
  objectPreviewUrl,
  previewKindFor,
  previewKindLabel,
  type PreviewKind,
} from "@/lib/client/object-preview";
import { formatBytes, formatDate } from "@/lib/format";

const TEXT_LIMIT = 1_048_576;

type ZipPreviewPayload = {
  kind: "zip";
  entryCount: number;
  truncated: boolean;
  totalUncompressedBytes: number;
  entries: Array<{
    name: string;
    isDir: boolean;
    size: number;
    compressedSize: number | null;
    date: string | null;
  }>;
};

type DocxPreviewPayload = {
  kind: "docx";
  html: string;
  warnings: string[];
};

export function ObjectPreviewDialog({
  objectId,
  objectKey,
  mimeType,
  compact = false,
  showTrigger = true,
  isOpen: controlledOpen,
  onOpenChange,
}: {
  objectId: string;
  objectKey: string;
  mimeType: string;
  compact?: boolean;
  showTrigger?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useI18n();

  const kind = useMemo(() => previewKindFor(mimeType, objectKey), [mimeType, objectKey]);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = controlledOpen ?? uncontrolledOpen;
  const setIsOpen = onOpenChange ?? setUncontrolledOpen;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [zipPayload, setZipPayload] = useState<ZipPreviewPayload | null>(null);
  const [docxPayload, setDocxPayload] = useState<DocxPreviewPayload | null>(null);

  const previewUrl = objectPreviewUrl(objectId, kind === "image" ? { width: 1600 } : undefined);
  const metaUrl = objectPreviewMetaUrl(objectId);
  const needsFetch = kind === "text" || kind === "zip" || kind === "docx";

  useEffect(() => {
    if (!isOpen || !needsFetch || !kind) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTextContent(null);
    setZipPayload(null);
    setDocxPayload(null);

    void (async () => {
      try {
        if (kind === "text") {
          const response = await fetch(previewUrl);
          if (!response.ok) {
            const payload = (await response.json().catch(() => null)) as { error?: string } | null;
            if (!cancelled) setError(payload?.error || t("preview.previewFailedToLoad"));
            return;
          }
          const buffer = await response.arrayBuffer();
          if (buffer.byteLength > TEXT_LIMIT) {
            if (!cancelled) setError(t("preview.fileTooLargeToPreviewInBrowserMax1Mb"));
            return;
          }
          const decoded = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
          if (!cancelled) setTextContent(decoded);
          return;
        }

        const response = await fetch(metaUrl);
        const payload = (await response.json().catch(() => null)) as
          | (ZipPreviewPayload & { error?: string })
          | (DocxPreviewPayload & { error?: string })
          | { error?: string }
          | null;
        if (!response.ok) {
          if (!cancelled) setError(payload?.error || t("preview.previewFailedToLoad"));
          return;
        }
        if (kind === "zip" && payload && "kind" in payload && payload.kind === "zip") {
          if (!cancelled) setZipPayload(payload);
          return;
        }
        if (kind === "docx" && payload && "kind" in payload && payload.kind === "docx") {
          if (!cancelled) setDocxPayload(payload);
          return;
        }
        if (!cancelled) setError(t("preview.invalidPreviewDataFormat"));
      } catch {
        if (!cancelled) setError(t("common.networkErrorRetry"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, kind, metaUrl, needsFetch, previewUrl]);

  if (!kind) return null;

  return (
    <>
      {showTrigger ? (
        <Button
          size={compact ? "sm" : "md"}
          type="button"
          variant="secondary"
          onPress={() => setIsOpen(true)}
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          {t("action.preview")}
        </Button>
      ) : null}

      <Modal
        isOpen={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) {
            setError(null);
            setTextContent(null);
            setZipPayload(null);
            setDocxPayload(null);
            setLoading(false);
          }
        }}
      >
        <Modal.Backdrop>
          <Modal.Container placement="center" size="lg">
            <Modal.Dialog className="max-h-[92vh] w-full max-w-4xl">
              <Modal.CloseTrigger />
              <Modal.Header className="min-w-0 pr-10">
                <Modal.Heading>{t("preview.titleWithKind", { kind: previewKindLabel(kind) })}</Modal.Heading>
                <TruncatedText className="mt-1 w-full text-sm text-muted" text={objectKey} />
              </Modal.Header>
              <Modal.Body className="min-h-48 overflow-auto">
                <PreviewBody
                  docxPayload={docxPayload}
                  error={error}
                  kind={kind}
                  loading={loading}
                  objectId={objectId}
                  previewUrl={previewUrl}
                  textContent={textContent}
                  zipPayload={zipPayload}
                />
              </Modal.Body>
              <Modal.Footer>
                <Button
                  type="button"
                  variant="secondary"
                  onPress={() => triggerDownload(`/api/objects/${objectId}/download`)}
                >
                  {t("preview.downloadOriginal")}
                </Button>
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

function PreviewBody({
  kind,
  previewUrl,
  loading,
  error,
  textContent,
  zipPayload,
  docxPayload,
  objectId,
}: {
  kind: PreviewKind;
  previewUrl: string;
  loading: boolean;
  error: string | null;
  textContent: string | null;
  zipPayload: ZipPreviewPayload | null;
  docxPayload: DocxPreviewPayload | null;
  objectId: string;
}) {
  const { t } = useI18n();

  if (kind === "office-unsupported") {
    return (
      <StatusMessage tone="warning">
        {t("preview.unsupportedFormat")}
      </StatusMessage>
    );
  }

  if (kind === "image") {
    return (
      <div className="flex justify-center rounded-2xl border border-border bg-white p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt={t("preview.objectPreview")} className="max-h-[65vh] max-w-full object-contain" src={previewUrl} />
      </div>
    );
  }

  if (kind === "pdf") {
    return (
      <iframe
        className="h-[70vh] w-full rounded-2xl border border-border bg-white"
        src={`${previewUrl}#toolbar=1&navpanes=0`}
        title={t("preview.pdfPreview")}
      />
    );
  }

  if (kind === "audio") {
    return (
      <div className="rounded-2xl border border-border bg-white p-6">
        <audio className="w-full" controls preload="metadata" src={previewUrl}>
          {t("preview.unsupportedAudio")}
        </audio>
      </div>
    );
  }

  if (kind === "video") {
    return (
      <div className="overflow-hidden rounded-2xl border border-border bg-black">
        <video className="max-h-[70vh] w-full" controls preload="metadata" src={previewUrl}>
          {t("preview.unsupportedVideo")}
        </video>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="md" />
      </div>
    );
  }

  if (error) {
    return <StatusMessage tone="error">{error}</StatusMessage>;
  }

  if (kind === "text") {
    return (
      <pre className="max-h-[65vh] overflow-auto rounded-2xl border border-border bg-white p-4 text-xs leading-6 break-words whitespace-pre-wrap text-foreground">
        {textContent ?? ""}
      </pre>
    );
  }

  if (kind === "zip" && zipPayload) {
    return <ZipPreviewView payload={zipPayload} />;
  }

  if (kind === "docx" && docxPayload) {
    return <DocxPreviewView payload={docxPayload} />;
  }

  return (
    <StatusMessage tone="warning">
      {t("preview.noContentPrefix")}{" "}
      <a className="underline" href={`/api/objects/${objectId}/download`}>
        {t("preview.downloadOriginal")}
      </a>
      {t("preview.noContentSuffix")}
    </StatusMessage>
  );
}

function ZipPreviewView({ payload }: { payload: ZipPreviewPayload }) {
  const { t } = useI18n();

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5">
          <FileArchive className="h-4 w-4" aria-hidden="true" />
          {t("preview.entryCount", { count: payload.entryCount })}
        </span>
        <span>{t("preview.uncompressedTotal", { size: formatBytes(payload.totalUncompressedBytes) })}</span>
        {payload.truncated ? (
          <span>{t("preview.truncatedEntries", { count: payload.entries.length })}</span>
        ) : null}
      </div>

      <div className="max-h-[60vh] overflow-auto rounded-2xl border border-border">
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-zinc-50 text-xs text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">{t("field.name")}</th>
              <th className="px-3 py-2 font-medium">{t("object.action.size")}</th>
              <th className="px-3 py-2 font-medium">{t("preview.tableModifiedAt")}</th>
            </tr>
          </thead>
          <tbody>
            {payload.entries.map((entry) => (
              <tr key={entry.name} className="border-t border-border/80">
                <td className="px-3 py-2">
                  <span className="inline-flex max-w-full items-start gap-2">
                    {entry.isDir ? (
                      <Folder className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                    ) : (
                      <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
                    )}
                    <span className="break-all font-mono text-xs">{entry.name}</span>
                  </span>
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-muted">
                  {entry.isDir ? "—" : formatBytes(entry.size)}
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-muted">
                  {entry.date ? formatDate(entry.date) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DocxPreviewView({ payload }: { payload: DocxPreviewPayload }) {
  const { t } = useI18n();

  return (
    <div className="space-y-3">
      {payload.warnings.length > 0 ? (
        <StatusMessage tone="warning">
          {t("preview.conversionWarning", { message: payload.warnings[0] })}
        </StatusMessage>
      ) : null}
      <div
        className="docx-preview max-h-[65vh] overflow-auto rounded-2xl border border-border bg-white p-5 text-sm leading-7 text-foreground"
        dangerouslySetInnerHTML={{ __html: payload.html }}
      />
    </div>
  );
}
