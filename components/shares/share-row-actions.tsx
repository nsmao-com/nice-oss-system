"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Spinner } from "@heroui/react";
import { Ban, Check, Copy, ExternalLink, FileText, QrCode, Terminal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { SoftTooltip } from "@/components/ui/soft-tooltip";
import { MoreActions, type MoreActionItem } from "@/components/ui/more-actions";
import { ShareQrDialog } from "@/components/shares/share-qr-dialog";
import { notifyError, notifySuccess } from "@/lib/client/notify";

function toViewUrl(directUrl: string) {
  try {
    const url = new URL(directUrl);
    if (!url.pathname.endsWith("/view")) {
      url.pathname = `${url.pathname.replace(/\/$/, "")}/view`;
    }
    return url.toString();
  } catch {
    return `${directUrl.replace(/\/$/, "")}/view`;
  }
}

function fileNameFromObjectKey(objectKey: string) {
  const base = objectKey.replaceAll("\\", "/").split("/").filter(Boolean).at(-1) || "download";
  return base.replace(/["\r\n]/g, "").slice(0, 180) || "download";
}

function buildCurlCommand(url: string, objectKey: string) {
  return `curl -L -o "${fileNameFromObjectKey(objectKey)}" "${url}"`;
}

export function ShareRowActions({
  shareId,
  url,
  urlWithSuffix,
  pageUrl,
  objectKey,
  isActive,
}: {
  shareId: string;
  url: string | null;
  urlWithSuffix?: string | null;
  pageUrl?: string | null;
  objectKey?: string;
  isActive: boolean;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [copied, setCopied] = useState<"direct" | "directSuffix" | "page" | "curl" | null>(null);
  const [pending, setPending] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const resolvedPageUrl = pageUrl || (url ? toViewUrl(url) : null);
  const hasDistinctSuffix = Boolean(urlWithSuffix) && urlWithSuffix !== url;

  async function copy(kind: "direct" | "directSuffix" | "page" | "curl") {
    let value: string | null = null;
    if (kind === "direct") value = url;
    else if (kind === "directSuffix") value = urlWithSuffix ?? null;
    else if (kind === "page") value = resolvedPageUrl;
    else if (url) {
      value = buildCurlCommand(
        hasDistinctSuffix && urlWithSuffix ? urlWithSuffix : url,
        objectKey || "download",
      );
    }
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      notifySuccess(
        kind === "page"
          ? t("share.create.detailLinkCopied")
          : kind === "directSuffix"
            ? t("share.create.directLinkWithSuffixCopied")
            : kind === "curl"
              ? t("share.create.curlCommandCopied")
              : t("share.create.directLinkCopied"),
      );
      window.setTimeout(() => setCopied(null), 1400);
    } catch {
      notifyError(t("common.copyFailed"), t("common.clipboardDenied"));
    }
  }

  function openUrl(target: string | null) {
    if (!target) return;
    window.open(target, "_blank", "noopener,noreferrer");
  }

  async function revoke() {
    setPending(true);
    try {
      const response = await fetch(`/api/shares/${shareId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        notifyError(t("action.revokeFailed"), payload.error || t("action.revokeFailed"));
        return;
      }
      notifySuccess(t("share.create.shareLinkRevoked"));
      router.refresh();
    } catch {
      notifyError(t("common.networkErrorRetry"));
    } finally {
      setPending(false);
    }
  }

  const moreItems = useMemo<MoreActionItem[]>(() => {
    if (!isActive) return [];
    const items: MoreActionItem[] = [];
    if (url) {
      items.push({
        id: "qr",
        label: t("share.qr.qrCode"),
        icon: <QrCode className="h-3.5 w-3.5" aria-hidden="true" />,
      });
      if (hasDistinctSuffix) {
        items.push({
          id: "copySuffix",
          label: t("share.create.withFileSuffix"),
          icon: <Copy className="h-3.5 w-3.5" aria-hidden="true" />,
        });
      }
      items.push({
        id: "curl",
        label: "curl",
        icon: <Terminal className="h-3.5 w-3.5" aria-hidden="true" />,
      });
    }
    if (resolvedPageUrl) {
      items.push(
        {
          id: "openPage",
          label: t("action.details"),
          icon: <FileText className="h-3.5 w-3.5" aria-hidden="true" />,
        },
        {
          id: "copyPage",
          label: t("share.row.copyDetailLink"),
          icon: <Copy className="h-3.5 w-3.5" aria-hidden="true" />,
        },
      );
    }
    return items;
  }, [hasDistinctSuffix, isActive, resolvedPageUrl, t, url]);

  function handleMoreAction(id: string) {
    if (id === "qr") setQrOpen(true);
    if (id === "copySuffix") void copy("directSuffix");
    if (id === "curl") void copy("curl");
    if (id === "openPage") openUrl(resolvedPageUrl);
    if (id === "copyPage") void copy("page");
  }

  if (!isActive && !url) return null;

  return (
    <div className="flex flex-nowrap items-center justify-end gap-2">
      {url && isActive ? (
        <>
          <SoftTooltip content={t("share.row.openDirectDownloadInNewWindow")} placement="top">
            <Button size="sm" type="button" variant="secondary" onPress={() => openUrl(url)}>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {t("share.row.directLink")}
            </Button>
          </SoftTooltip>
          <SoftTooltip content={t("share.row.copyDirectLinkWithoutSuffix")} placement="top">
            <Button
              aria-label={t("share.row.copyDirectLink")}
              size="sm"
              type="button"
              variant="secondary"
              onPress={() => void copy("direct")}
            >
              {copied === "direct" ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied === "direct" ? t("common.copied") : t("common.copy")}
            </Button>
          </SoftTooltip>
        </>
      ) : null}

      {isActive ? (
        <SoftTooltip content={t("share.row.linkStopsWorkingImmediatelyAfterRevoke")} placement="top">
          <Button
            isDisabled={pending}
            size="sm"
            type="button"
            variant="danger-soft"
            onPress={() => void revoke()}
          >
            {pending ? <Spinner color="current" size="sm" /> : <Ban className="h-3.5 w-3.5" aria-hidden="true" />}
            {t("action.revoke")}
          </Button>
        </SoftTooltip>
      ) : null}

      <MoreActions items={moreItems} onAction={handleMoreAction} />

      {url && isActive ? (
        <ShareQrDialog
          compact
          isOpen={qrOpen}
          showTrigger={false}
          url={url}
          onOpenChange={setQrOpen}
        />
      ) : null}
    </div>
  );
}
