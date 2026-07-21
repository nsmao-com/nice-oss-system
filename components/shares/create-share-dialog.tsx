"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Ban, Check, Copy, ExternalLink, Link2, Terminal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { ShareQrDialog } from "@/components/shares/share-qr-dialog";
import { AppSwitch } from "@/components/ui/app-switch";
import { Field } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { StatusChip } from "@/components/ui/status-chip";
import { StatusMessage } from "@/components/ui/status-message";
import { TruncatedText } from "@/components/ui/truncated-text";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import {
  buildSharePayload,
  SHARE_DOWNLOAD_OPTIONS,
  SHARE_EXPIRY_OPTIONS,
} from "@/lib/client/share-form";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MessageKey } from "@/lib/i18n/messages/zh";

const MODE_OPTIONS: ReadonlyArray<{ id: string; labelKey: MessageKey }> = [
  { id: "direct", labelKey: "share.create.directDownloadDefault" },
  { id: "page", labelKey: "share.create.openDetailPage" },
];

const SUFFIX_OPTIONS: ReadonlyArray<{ id: string; labelKey: MessageKey }> = [
  { id: "none", labelKey: "share.create.withoutSuffix" },
  { id: "ext", labelKey: "share.create.withFileSuffix" },
];

type DialogTab = "existing" | "create";

type ExistingShare = {
  id: string;
  label: string | null;
  url: string | null;
  urlWithSuffix: string | null;
  pageUrl: string | null;
  expiresAt: string | null;
  maxDownloads: number | null;
  downloadCount: number;
  isActive: boolean;
  passwordProtected: boolean;
  createdAt: string;
};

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

function SegmentTabs({
  value,
  onChange,
  existingCount,
}: {
  value: DialogTab;
  onChange: (next: DialogTab) => void;
  existingCount: number;
}) {
  const { t } = useI18n();

  return (
    <div
      aria-label={t("share.create.shareActions")}
      className="grid grid-cols-2 rounded-2xl bg-[#eef1f6] p-1"
      role="tablist"
    >
      <button
        aria-selected={value === "existing"}
        className={cn(
          "rounded-xl px-3 py-2 text-sm font-semibold transition",
          value === "existing"
            ? "bg-white text-foreground shadow-[0_4px_12px_rgba(28,36,48,0.08)]"
            : "text-muted hover:text-foreground",
        )}
        role="tab"
        type="button"
        onClick={() => onChange("existing")}
      >
        {existingCount > 0
          ? t("share.create.existingLinksCount", { count: existingCount })
          : t("share.create.existingLinks")}
      </button>
      <button
        aria-selected={value === "create"}
        className={cn(
          "rounded-xl px-3 py-2 text-sm font-semibold transition",
          value === "create"
            ? "bg-white text-foreground shadow-[0_4px_12px_rgba(28,36,48,0.08)]"
            : "text-muted hover:text-foreground",
        )}
        role="tab"
        type="button"
        onClick={() => onChange("create")}
      >
        {t("share.create.regenerate")}
      </button>
    </div>
  );
}

function LinkCard({
  title,
  hint,
  value,
  copied,
  onCopy,
  onOpen,
}: {
  title: string;
  hint: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  onOpen: () => void;
}) {
  const { t } = useI18n();

  return (
    <div className="rounded-xl border border-border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">{title}</p>
          <p className="mt-1 text-xs text-muted">{hint}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" type="button" variant="secondary" onPress={onOpen}>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            {t("action.open")}
          </Button>
          <Button size="sm" type="button" variant="secondary" onPress={onCopy}>
            {copied ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copied ? t("common.copied") : t("common.copy")}
          </Button>
        </div>
      </div>
      <p className="mt-2 break-all font-mono text-sm leading-6">{value}</p>
    </div>
  );
}

export function CreateShareDialog({
  objectId,
  objectKey,
  triggerLabel,
  compact = false,
}: {
  objectId: string;
  objectKey: string;
  triggerLabel?: string;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const resolvedTriggerLabel = triggerLabel ?? t("share.label");
  const modeOptions = useMemo(
    () => MODE_OPTIONS.map((option) => ({ id: option.id, label: t(option.labelKey) })),
    [t],
  );
  const suffixOptions = useMemo(
    () => SUFFIX_OPTIONS.map((option) => ({ id: option.id, label: t(option.labelKey) })),
    [t],
  );

  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState<DialogTab>("create");
  const [isPending, setIsPending] = useState(false);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [existingShares, setExistingShares] = useState<ExistingShare[]>([]);
  const [selectedShareId, setSelectedShareId] = useState<string | null>(null);
  const [createdDirectUrl, setCreatedDirectUrl] = useState<string | null>(null);
  const [createdDirectUrlWithSuffix, setCreatedDirectUrlWithSuffix] = useState<string | null>(null);
  const [createdPageUrl, setCreatedPageUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<"direct" | "directSuffix" | "page" | "curl" | null>(null);
  const [label, setLabel] = useState("");
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [password, setPassword] = useState("");
  const [expiryKey, setExpiryKey] = useState("never");
  const [downloadKey, setDownloadKey] = useState("unlimited");
  const [allowedIpsText, setAllowedIpsText] = useState("");
  const [modeKey, setModeKey] = useState("direct");
  const [suffixKey, setSuffixKey] = useState("none");

  function resetForm() {
    setError(null);
    setFieldErrors({});
    setCreatedDirectUrl(null);
    setCreatedDirectUrlWithSuffix(null);
    setCreatedPageUrl(null);
    setCopiedKey(null);
    setLabel("");
    setPasswordEnabled(false);
    setPassword("");
    setExpiryKey("never");
    setDownloadKey("unlimited");
    setAllowedIpsText("");
    setModeKey("direct");
    setSuffixKey("none");
  }

  function resetAll() {
    resetForm();
    setTab("create");
    setExistingShares([]);
    setSelectedShareId(null);
    setLoadingExisting(false);
    setRevokingId(null);
  }

  async function loadExistingShares(preferShareId?: string | null) {
    setLoadingExisting(true);
    try {
      const response = await fetch(`/api/shares?objectId=${encodeURIComponent(objectId)}&active=1`);
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("share.create.failedToLoadShareLink"));
        notifyError(t("share.create.failedToLoadShareLink"), parsed.summary);
        setExistingShares([]);
        setSelectedShareId(null);
        setTab("create");
        return;
      }
      const payload = (await response.json()) as { shares?: ExistingShare[] };
      const shares = (payload.shares ?? []).filter((item) => item.isActive && item.url);
      setExistingShares(shares);
      const nextSelected =
        (preferShareId && shares.find((item) => item.id === preferShareId)?.id) ||
        shares[0]?.id ||
        null;
      setSelectedShareId(nextSelected);
      setTab(shares.length > 0 ? "existing" : "create");
    } catch {
      notifyError(t("common.networkErrorRetry"));
      setExistingShares([]);
      setSelectedShareId(null);
      setTab("create");
    } finally {
      setLoadingExisting(false);
    }
  }

  async function openDialog() {
    resetAll();
    setIsOpen(true);
    await loadExistingShares();
  }

  async function createShare() {
    if (isPending) return;
    setError(null);
    setFieldErrors({});

    if (passwordEnabled && password.trim().length < 6) {
      setFieldErrors({ password: t("share.passwordMinHint") });
      setError(t("share.passwordHintLong"));
      return;
    }

    setIsPending(true);

    try {
      const response = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objectId,
          ...buildSharePayload({
            label,
            passwordEnabled,
            password,
            expiryKey,
            downloadKey,
            allowedIpsText,
          }),
        }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("share.create.failedToCreateShareLink"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("share.create.failedToCreateShareLink"), parsed.summary);
        return;
      }
      const payload = (await response.json()) as {
        share?: {
          id?: string;
          url: string;
          urlWithSuffix?: string;
          pageUrl?: string;
        };
      };
      const direct = payload.share?.url ?? null;
      const directWithSuffix = payload.share?.urlWithSuffix ?? direct;
      const page = payload.share?.pageUrl ?? (direct ? toViewUrl(direct) : null);
      setCreatedDirectUrl(direct);
      setCreatedDirectUrlWithSuffix(directWithSuffix);
      setCreatedPageUrl(page);
      notifySuccess(t("share.create.shareLinkCreated"));
      await loadExistingShares(payload.share?.id ?? null);
      setTab("existing");
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setIsPending(false);
    }
  }

  async function revokeShare(shareId: string) {
    if (revokingId) return;
    setRevokingId(shareId);
    try {
      const response = await fetch(`/api/shares/${shareId}`, { method: "DELETE" });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.revokeFailed"));
        notifyError(t("action.revokeFailed"), parsed.summary);
        return;
      }
      notifySuccess(t("share.create.shareLinkRevoked"));
      await loadExistingShares();
      router.refresh();
    } catch {
      notifyError(t("common.networkErrorRetry"));
    } finally {
      setRevokingId(null);
    }
  }

  async function copyText(
    kind: "direct" | "directSuffix" | "page" | "curl",
    value: string | null,
    successTitle: string,
  ) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      notifySuccess(successTitle);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      notifyError(t("common.copyFailed"), t("common.clipboardDenied"));
    }
  }

  function openUrl(value: string | null) {
    if (!value) return;
    window.open(value, "_blank", "noopener,noreferrer");
  }

  const selectedShare = existingShares.find((item) => item.id === selectedShareId) ?? null;
  const viewingDirectUrl = selectedShare?.url ?? createdDirectUrl;
  const viewingDirectUrlWithSuffix =
    selectedShare?.urlWithSuffix ?? createdDirectUrlWithSuffix ?? viewingDirectUrl;
  const viewingPageUrl =
    selectedShare?.pageUrl ?? createdPageUrl ?? (viewingDirectUrl ? toViewUrl(viewingDirectUrl) : null);
  const preferredDirectUrl =
    suffixKey === "ext" ? viewingDirectUrlWithSuffix : viewingDirectUrl;
  const hasDistinctSuffix =
    Boolean(viewingDirectUrlWithSuffix) && viewingDirectUrlWithSuffix !== viewingDirectUrl;
  const showResultLinks = tab === "existing" ? Boolean(selectedShare?.url) : Boolean(createdDirectUrl);

  return (
    <>
      <Button
        size={compact ? "sm" : "md"}
        type="button"
        variant="secondary"
        onPress={() => {
          void openDialog();
        }}
      >
        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
        {resolvedTriggerLabel}
      </Button>

      <Modal
        isOpen={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) resetAll();
        }}
      >
        <Modal.Backdrop>
          <Modal.Container placement="center" size="lg">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header className="min-w-0 pr-10">
                <Modal.Heading>{t("share.create.modalTitle")}</Modal.Heading>
                <TruncatedText className="mt-1 w-full text-sm text-muted" text={objectKey} />
              </Modal.Header>

              <Modal.Body className="flex flex-col gap-4">
                <SegmentTabs
                  existingCount={existingShares.length}
                  value={tab}
                  onChange={(next) => {
                    setTab(next);
                    setError(null);
                    setCopiedKey(null);
                    if (next === "create") {
                      setCreatedDirectUrl(null);
                      setCreatedDirectUrlWithSuffix(null);
                      setCreatedPageUrl(null);
                    }
                  }}
                />

                {tab === "existing" ? (
                  loadingExisting ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
                      <Spinner color="current" size="sm" />
                      {t("share.create.loadingExisting")}
                    </div>
                  ) : existingShares.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-border bg-[#f7f8fb] px-4 py-8 text-center">
                      <p className="text-sm font-semibold">{t("share.create.noActiveLinksTitle")}</p>
                      <p className="mt-1 text-xs text-muted">{t("share.create.noActiveLinksHint")}</p>
                      <Button
                        className="mt-4"
                        size="sm"
                        type="button"
                        variant="primary"
                        onPress={() => setTab("create")}
                      >
                        {t("share.create.goGenerate")}
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col gap-2">
                        {existingShares.map((share) => {
                          const selected = share.id === selectedShareId;
                          return (
                            <button
                              className={cn(
                                "rounded-2xl border px-4 py-3 text-left transition",
                                selected
                                  ? "border-accent bg-accent/5 shadow-sm"
                                  : "border-border bg-white hover:border-accent/40",
                              )}
                              key={share.id}
                              type="button"
                              onClick={() => {
                                setSelectedShareId(share.id);
                                setCopiedKey(null);
                              }}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-sm font-semibold">
                                  {share.label?.trim() || t("share.create.untitledShare")}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {share.passwordProtected ? (
                                    <StatusChip label={t("share.hasPassword")} tone="warning" />
                                  ) : (
                                    <StatusChip label={t("share.publicLabel")} tone="accent" />
                                  )}
                                  <StatusChip label={t("status.active")} tone="success" />
                                </div>
                              </div>
                              <p className="mt-1 text-xs text-muted">
                                {t("share.create.metaCreatedAt", { date: formatDate(share.createdAt) })}
                                {share.expiresAt
                                  ? t("share.create.metaExpiresAt", { date: formatDate(share.expiresAt) })
                                  : t("unit.noExpirySuffix")}
                                {share.maxDownloads != null
                                  ? t("share.create.metaDownloadCountMax", {
                                      count: share.downloadCount,
                                      max: share.maxDownloads,
                                    })
                                  : t("share.create.metaDownloadCount", { count: share.downloadCount })}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      {selectedShare?.url ? (
                        <>
                          <div className="rounded-xl border border-border bg-white p-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                                  {t("share.create.curlScriptTitle")}
                                </p>
                                <p className="mt-1 text-xs text-muted">{t("share.create.curlScriptHint")}</p>
                              </div>
                              <Button
                                size="sm"
                                type="button"
                                variant="secondary"
                                onPress={() =>
                                  void copyText(
                                    "curl",
                                    buildCurlCommand(
                                      (suffixKey === "ext" && viewingDirectUrlWithSuffix
                                        ? viewingDirectUrlWithSuffix
                                        : viewingDirectUrl) ?? "",
                                      objectKey,
                                    ),
                                    t("share.create.curlCommandCopied"),
                                  )
                                }
                              >
                                {copiedKey === "curl" ? (
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                {copiedKey === "curl" ? t("common.copied") : t("share.copyCurl")}
                              </Button>
                            </div>
                            <p className="mt-2 break-all font-mono text-sm leading-6">
                              {buildCurlCommand(
                                (suffixKey === "ext" && viewingDirectUrlWithSuffix
                                  ? viewingDirectUrlWithSuffix
                                  : viewingDirectUrl) ?? "",
                                objectKey,
                              )}
                            </p>
                          </div>

                          <LinkCard
                            copied={copiedKey === "direct"}
                            hint={t("share.create.downloadOnOpenSToken")}
                            title={t("share.create.directDownloadNoSuffix")}
                            value={selectedShare.url}
                            onCopy={() => void copyText("direct", selectedShare.url, t("share.create.directLinkCopied"))}
                            onOpen={() => openUrl(selectedShare.url)}
                          />

                          {hasDistinctSuffix && viewingDirectUrlWithSuffix ? (
                            <LinkCard
                              copied={copiedKey === "directSuffix"}
                              hint={t("share.create.downloadOnOpenWithFileExtension")}
                              title={t("share.create.directDownloadWithSuffix")}
                              value={viewingDirectUrlWithSuffix}
                              onCopy={() =>
                                void copyText("directSuffix", viewingDirectUrlWithSuffix, t("share.create.directLinkWithSuffixCopied"))
                              }
                              onOpen={() => openUrl(viewingDirectUrlWithSuffix)}
                            />
                          ) : null}

                          {viewingPageUrl ? (
                            <LinkCard
                              copied={copiedKey === "page"}
                              hint={t("share.create.showFileInfoFirstThenDownloadManually")}
                              title={t("share.create.detailPage")}
                              value={viewingPageUrl}
                              onCopy={() => void copyText("page", viewingPageUrl, t("share.create.detailLinkCopied"))}
                              onOpen={() => openUrl(viewingPageUrl)}
                            />
                          ) : null}
                        </>
                      ) : null}
                    </>
                  )
                ) : createdDirectUrl ? (
                  <>
                    <StatusMessage tone="success">{t("share.create.newLinkSuccess")}</StatusMessage>
                    <div className="rounded-xl border border-border bg-white p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                            {t("share.create.curlScriptTitle")}
                          </p>
                          <p className="mt-1 text-xs text-muted">{t("share.create.curlScriptHint")}</p>
                        </div>
                        <Button
                          size="sm"
                          type="button"
                          variant="secondary"
                          onPress={() =>
                            void copyText(
                              "curl",
                              buildCurlCommand(
                                (suffixKey === "ext" && createdDirectUrlWithSuffix
                                  ? createdDirectUrlWithSuffix
                                  : createdDirectUrl) ?? "",
                                objectKey,
                              ),
                              t("share.create.curlCommandCopied"),
                            )
                          }
                        >
                          {copiedKey === "curl" ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {copiedKey === "curl" ? t("common.copied") : t("share.copyCurl")}
                        </Button>
                      </div>
                      <p className="mt-2 break-all font-mono text-sm leading-6">
                        {buildCurlCommand(
                          (suffixKey === "ext" && createdDirectUrlWithSuffix
                            ? createdDirectUrlWithSuffix
                            : createdDirectUrl) ?? "",
                          objectKey,
                        )}
                      </p>
                    </div>

                    <LinkCard
                      copied={copiedKey === "direct"}
                      hint={t("share.create.downloadOnOpenSToken")}
                      title={t("share.create.directDownloadNoSuffix")}
                      value={createdDirectUrl}
                      onCopy={() => void copyText("direct", createdDirectUrl, t("share.create.directLinkCopied"))}
                      onOpen={() => openUrl(createdDirectUrl)}
                    />

                    {createdDirectUrlWithSuffix && createdDirectUrlWithSuffix !== createdDirectUrl ? (
                      <LinkCard
                        copied={copiedKey === "directSuffix"}
                        hint={t("share.create.downloadOnOpenWithFileExtension")}
                        title={t("share.create.directDownloadWithSuffix")}
                        value={createdDirectUrlWithSuffix}
                        onCopy={() =>
                          void copyText("directSuffix", createdDirectUrlWithSuffix, t("share.create.directLinkWithSuffixCopied"))
                        }
                        onOpen={() => openUrl(createdDirectUrlWithSuffix)}
                      />
                    ) : null}

                    {createdPageUrl ? (
                      <LinkCard
                        copied={copiedKey === "page"}
                        hint={t("share.create.showFileInfoFirstThenDownloadManually")}
                        title={t("share.create.detailPage")}
                        value={createdPageUrl}
                        onCopy={() => void copyText("page", createdPageUrl, t("share.create.detailLinkCopied"))}
                        onOpen={() => openUrl(createdPageUrl)}
                      />
                    ) : null}
                  </>
                ) : (
                  <div className="flex flex-col gap-5">
                    {existingShares.length > 0 ? (
                      <StatusMessage tone="warning">
                        {t("share.create.existingLinksWarning", { count: existingShares.length })}
                      </StatusMessage>
                    ) : null}

                    <Field
                      description={t("share.create.optionalNoteToIdentifyTheLinkInTheList")}
                      error={fieldErrors.label}
                      examples={[
                        { label: t("share.create.customerDelivery"), value: t("share.create.customerDeliveryPackage") },
                        { label: t("share.create.internalPreview"), value: t("share.create.internalPreview") },
                        { label: t("share.create.temporaryTest"), value: t("share.create.temporaryTestLink") },
                      ]}
                      hint={t("field.optional")}
                      label={t("field.note")}
                      name="label"
                      placeholder={t("share.create.eGCustomerDelivery")}
                      value={label}
                      onChange={(event) => setLabel(event.target.value)}
                    />

                    <div className="grid gap-4 sm:grid-cols-2">
                      <SelectField
                        hint={t("share.create.directDownloadByDefaultGoodForHostingPanels")}
                        label={t("share.create.linkMode")}
                        options={modeOptions}
                        selectedKey={modeKey}
                        onSelectionChange={setModeKey}
                      />
                      <SelectField
                        hint={
                          modeKey === "page"
                            ? t("share.create.affectsDirectLinksOnlyDetailPageUnchanged")
                            : t("share.create.suffixHelpsPackageManagersDetectExtension")
                        }
                        label={t("share.create.directLinkSuffix")}
                        options={suffixOptions}
                        selectedKey={suffixKey}
                        onSelectionChange={setSuffixKey}
                      />
                    </div>

                    <div className="rounded-2xl border border-border bg-white px-4 py-3">
                      <AppSwitch
                        description={t("share.create.whenOffLinkDownloadsDirectlyForPanelsScripts")}
                        isSelected={passwordEnabled}
                        label={t("share.passwordProtection")}
                        onChange={setPasswordEnabled}
                      />
                      {passwordEnabled ? (
                        <div className="mt-3">
                          <Field
                            description={t("share.create.whenOnShareAccessRequiresAPasswordUsuallyOffForS")}
                            error={fieldErrors.password}
                            examples={[
                              { label: "Share123", value: "Share123" },
                              { label: "Demo@2026", value: "Demo@2026" },
                            ]}
                            hint={t("field.minSixChars")}
                            label={t("field.sharePassword")}
                            name="password"
                            placeholder={t("share.create.setAccessPassword")}
                            type="password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                          />
                        </div>
                      ) : null}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <SelectField
                        error={fieldErrors.expiresAt}
                        hint={t("share.create.optionalDefaultIsNoExpiry")}
                        label={t("field.expiry")}
                        options={[...SHARE_EXPIRY_OPTIONS]}
                        selectedKey={expiryKey}
                        onSelectionChange={setExpiryKey}
                      />
                      <SelectField
                        error={fieldErrors.maxDownloads}
                        hint={t("share.create.optionalDefaultIsNoLimit")}
                        label={t("field.downloadLimit")}
                        options={[...SHARE_DOWNLOAD_OPTIONS]}
                        selectedKey={downloadKey}
                        onSelectionChange={setDownloadKey}
                      />
                    </div>

                    <Field
                      description={t("share.create.blankNoLimitOnlyTheseIpsCidrsMayAccessThisShare")}
                      error={fieldErrors.allowedIps}
                      examples={[
                        { label: t("field.singleIp"), value: "203.0.113.10" },
                        { label: t("share.create.corporateNetworkRange"), value: "10.0.0.0/8,192.168.0.0/16" },
                      ]}
                      hint={t("field.commaOrNewline")}
                      label={t("share.create.accessIpAllowlist")}
                      multiline
                      name="allowedIps"
                      rows={2}
                      value={allowedIpsText}
                      onChange={(event) => setAllowedIpsText(event.target.value)}
                    />

                    {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
                  </div>
                )}
              </Modal.Body>

              <Modal.Footer>
                {tab === "existing" && selectedShare ? (
                  <>
                    <Button
                      isDisabled={Boolean(revokingId)}
                      type="button"
                      variant="danger"
                      onPress={() => {
                        void revokeShare(selectedShare.id);
                      }}
                    >
                      {revokingId === selectedShare.id ? (
                        <Spinner color="current" size="sm" />
                      ) : (
                        <Ban className="h-4 w-4" aria-hidden="true" />
                      )}
                      {t("share.create.revokeThisLink")}
                    </Button>
                    <ShareQrDialog compact url={preferredDirectUrl} />
                    <Button type="button" variant="ghost" onPress={() => setIsOpen(false)}>
                      {t("common.done")}
                    </Button>
                    {preferredDirectUrl ? (
                      <Button
                        type="button"
                        variant="primary"
                        onPress={() =>
                          openUrl(
                            modeKey === "page"
                              ? viewingPageUrl
                              : suffixKey === "ext" && hasDistinctSuffix
                                ? viewingDirectUrlWithSuffix
                                : viewingDirectUrl,
                          )
                        }
                      >
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        {t("share.create.openDirectLink")}
                      </Button>
                    ) : null}
                  </>
                ) : tab === "create" && !createdDirectUrl ? (
                  <>
                    <Button type="button" variant="ghost" onPress={() => setIsOpen(false)}>
                      {t("common.cancel")}
                    </Button>
                    <Button
                      isDisabled={isPending}
                      type="button"
                      variant="primary"
                      onPress={() => {
                        void createShare();
                      }}
                    >
                      {isPending ? <Spinner color="current" size="sm" /> : null}
                      {t("share.create.generateLink")}
                    </Button>
                  </>
                ) : (
                  <>
                    <ShareQrDialog compact url={preferredDirectUrl} />
                    <Button type="button" variant="ghost" onPress={() => setIsOpen(false)}>
                      {t("common.done")}
                    </Button>
                    {showResultLinks && preferredDirectUrl ? (
                      <Button
                        type="button"
                        variant="primary"
                        onPress={() => openUrl(preferredDirectUrl)}
                      >
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        {t("share.create.openDirectLink")}
                      </Button>
                    ) : null}
                  </>
                )}
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
