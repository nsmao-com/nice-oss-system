"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Card, Spinner } from "@heroui/react";
import { RotateCcw, Save, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { AppSwitch } from "@/components/ui/app-switch";
import { Field } from "@/components/ui/field";
import { NumberField } from "@/components/ui/number-field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { formatBytes, bytesUnitDescription } from "@/lib/format";
import type { SystemPolicy } from "@/lib/system-policy";

const GB = 1024 ** 3;
const MB = 1024 ** 2;

function listToText(items: string[]) {
  return items.join(", ");
}

function textToList(value: string) {
  return value
    .split(/[\n,，\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function PolicySwitch({
  label,
  description,
  isSelected,
  isDisabled,
  onChange,
}: {
  label: string;
  description: string;
  isSelected: boolean;
  isDisabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-white px-4 py-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        <p className="mt-1 text-xs text-muted">{description}</p>
      </div>
      <AppSwitch
        aria-label={label}
        isDisabled={isDisabled}
        isSelected={isSelected}
        onChange={onChange}
      />
    </div>
  );
}

export function SystemSettingsForm({
  initialPolicy,
  defaults,
}: {
  initialPolicy: SystemPolicy;
  defaults: SystemPolicy;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [policy, setPolicy] = useState(initialPolicy);
  const [blockedText, setBlockedText] = useState(listToText(initialPolicy.blockedExtensions));
  const [allowedExtText, setAllowedExtText] = useState(listToText(initialPolicy.allowedExtensions));
  const [mimeText, setMimeText] = useState(listToText(initialPolicy.allowedMimePrefixes));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const maxUploadMb = useMemo(
    () => Math.round((policy.maxUploadBytes / MB) * 100) / 100,
    [policy.maxUploadBytes],
  );
  const defaultQuotaGb = useMemo(
    () => Math.round((policy.defaultUserQuotaBytes / GB) * 100) / 100,
    [policy.defaultUserQuotaBytes],
  );
  const multipartThresholdMb = useMemo(
    () => Math.round((policy.multipartThresholdBytes / MB) * 100) / 100,
    [policy.multipartThresholdBytes],
  );
  const multipartPartMb = useMemo(
    () => Math.round((policy.multipartPartSizeBytes / MB) * 100) / 100,
    [policy.multipartPartSizeBytes],
  );

  function applyDefaults() {
    setPolicy(defaults);
    setBlockedText(listToText(defaults.blockedExtensions));
    setAllowedExtText(listToText(defaults.allowedExtensions));
    setMimeText(listToText(defaults.allowedMimePrefixes));
    setError(null);
    setFieldErrors({});
  }

  async function save() {
    if (pending) return;
    setPending(true);
    setError(null);
    setFieldErrors({});

    const payload: SystemPolicy = {
      ...policy,
      blockedExtensions: textToList(blockedText),
      allowedExtensions: textToList(allowedExtText),
      allowedMimePrefixes: textToList(mimeText),
      requireSharePassword: !policy.allowAnonymousShares ? true : policy.requireSharePassword,
    };

    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.saveFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("action.saveFailed"), parsed.summary);
        return;
      }
      const body = (await response.json()) as { policy: SystemPolicy };
      setPolicy(body.policy);
      setBlockedText(listToText(body.policy.blockedExtensions));
      setAllowedExtText(listToText(body.policy.allowedExtensions));
      setMimeText(listToText(body.policy.allowedMimePrefixes));
      notifySuccess(t("admin.policy.systemPolicyUpdated"), t("admin.policy.appliesToNewUploadsAndSharesImmediately"));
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
    <div className="flex flex-col gap-5">
      <Card className="border border-border shadow-sm" variant="secondary">
        <Card.Header className="border-b border-border px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <Card.Title>{t("admin.settings.opsTitle")}</Card.Title>
              <p className="mt-1 text-sm text-muted">
                {t("admin.settings.opsDescription", { size: formatBytes(policy.maxUploadBytes) })}
              </p>
            </div>
          </div>
        </Card.Header>
        <Card.Content className="grid gap-5 p-6 lg:grid-cols-2">
          <NumberField
            description={bytesUnitDescription(policy.maxUploadBytes, "MB")}
            error={fieldErrors.maxUploadBytes}
            hint={t("unit.mb")}
            label={t("admin.policy.maxSingleUploadSize")}
            min={1}
            step={1}
            isRequired
            value={maxUploadMb}
            onChange={(value) =>
              setPolicy((current) => ({
                ...current,
                maxUploadBytes: Math.round((value ?? 0) * MB),
              }))
            }
          />
          <NumberField
            description={`${bytesUnitDescription(policy.defaultUserQuotaBytes, "GB")}${t("admin.settings.quotaDefaultSuffix")}`}
            error={fieldErrors.defaultUserQuotaBytes}
            hint={t("unit.gb")}
            label={t("admin.policy.defaultUserQuota")}
            min={0}
            step={0.1}
            isRequired
            value={defaultQuotaGb}
            onChange={(value) =>
              setPolicy((current) => ({
                ...current,
                defaultUserQuotaBytes: Math.round((value ?? 0) * GB),
              }))
            }
          />
          <NumberField
            error={fieldErrors.maxBucketsPerUser}
            label={t("admin.policy.maxBucketsPerUser")}
            min={1}
            step={1}
            isRequired
            value={policy.maxBucketsPerUser}
            onChange={(value) =>
              setPolicy((current) => ({ ...current, maxBucketsPerUser: value ?? 1 }))
            }
          />
          <NumberField
            error={fieldErrors.maxObjectsPerBucket}
            label={t("admin.policy.maxObjectsPerBucket")}
            min={1}
            step={1}
            isRequired
            value={policy.maxObjectsPerBucket}
            onChange={(value) =>
              setPolicy((current) => ({ ...current, maxObjectsPerBucket: value ?? 1 }))
            }
          />
          <NumberField
            error={fieldErrors.maxActiveSharesPerUser}
            label={t("admin.policy.maxActiveSharesPerUser")}
            min={0}
            step={1}
            isRequired
            value={policy.maxActiveSharesPerUser}
            onChange={(value) =>
              setPolicy((current) => ({ ...current, maxActiveSharesPerUser: value ?? 0 }))
            }
          />
          <NumberField
            error={fieldErrors.maxShareExpiryDays}
            hint={t("unit.day")}
            label={t("admin.policy.maxShareLifetime")}
            min={1}
            step={1}
            isRequired
            value={policy.maxShareExpiryDays}
            onChange={(value) =>
              setPolicy((current) => ({ ...current, maxShareExpiryDays: value ?? 1 }))
            }
          />
          <NumberField
            error={fieldErrors.trashRetentionDays}
            hint={t("admin.policy.daysDefaultTrashRetention")}
            label={t("bucket.advanced.trashRetentionDays")}
            min={1}
            step={1}
            isRequired
            value={policy.trashRetentionDays}
            onChange={(value) =>
              setPolicy((current) => ({ ...current, trashRetentionDays: value ?? 30 }))
            }
          />
          <NumberField
            description={`${bytesUnitDescription(policy.multipartThresholdBytes, "MB")}${t("admin.settings.multipartThresholdSuffix")}`}
            error={fieldErrors.multipartThresholdBytes}
            hint={t("unit.mb")}
            label={t("admin.policy.multipartThreshold")}
            min={1}
            step={1}
            isRequired
            value={multipartThresholdMb}
            onChange={(value) =>
              setPolicy((current) => ({
                ...current,
                multipartThresholdBytes: Math.round((value ?? 8) * MB),
              }))
            }
          />
          <NumberField
            description={`${bytesUnitDescription(policy.multipartPartSizeBytes, "MB")}${t("admin.settings.partSizeSuffix")}`}
            error={fieldErrors.multipartPartSizeBytes}
            hint={t("unit.mb")}
            label={t("admin.policy.partSize")}
            min={1}
            step={1}
            isRequired
            value={multipartPartMb}
            onChange={(value) =>
              setPolicy((current) => ({
                ...current,
                multipartPartSizeBytes: Math.round((value ?? 8) * MB),
              }))
            }
          />
        </Card.Content>
      </Card>

      <Card className="border border-border shadow-sm" variant="secondary">
        <Card.Header className="border-b border-border px-6 py-5">
          <Card.Title>{t("admin.settings.shareSecurityTitle")}</Card.Title>
          <p className="mt-1 text-sm text-muted">{t("admin.settings.shareSecurityDescription")}</p>
        </Card.Header>
        <Card.Content className="flex flex-col gap-5 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <PolicySwitch
              label={t("admin.policy.allowPasswordlessShares")}
              description={t("admin.policy.whenOffNewSharesMustHaveAPassword")}
              isSelected={policy.allowAnonymousShares}
              onChange={(checked) =>
                setPolicy((current) => ({
                  ...current,
                  allowAnonymousShares: checked,
                  requireSharePassword: checked ? current.requireSharePassword : true,
                }))
              }
            />
            <PolicySwitch
              label={t("admin.policy.requireSharePassword")}
              description={t("admin.policy.requirePasswordEvenWhenPasswordlessSharesAreAllo")}
              isDisabled={!policy.allowAnonymousShares}
              isSelected={policy.requireSharePassword || !policy.allowAnonymousShares}
              onChange={(checked) =>
                setPolicy((current) => ({ ...current, requireSharePassword: checked }))
              }
            />
            <PolicySwitch
              label={t("admin.policy.magicByteConsistencyCheck")}
              description={t("admin.policy.verifyFileHeaderMatchesExtensionMimeToBlockDisgu")}
              isSelected={policy.enableMagicByteCheck}
              onChange={(checked) =>
                setPolicy((current) => ({ ...current, enableMagicByteCheck: checked }))
              }
            />
            <PolicySwitch
              label={t("admin.policy.heuristicMalwareScan")}
              description={t("admin.policy.blockCommonPeElfScriptMalwareAndWebshellSignatur")}
              isSelected={policy.enableHeuristicMalwareScan}
              onChange={(checked) =>
                setPolicy((current) => ({ ...current, enableHeuristicMalwareScan: checked }))
              }
            />
            <PolicySwitch
              label={t("admin.policy.clamavVirusScan")}
              description={t("admin.policy.requiresOssClamavHostEnablingWithoutItFailsUploa")}
              isSelected={policy.enableVirusScan}
              onChange={(checked) =>
                setPolicy((current) => ({ ...current, enableVirusScan: checked }))
              }
            />
            <PolicySwitch
              label={t("admin.policy.blockDoubleExtensionDisguises")}
              description={t("admin.policy.blockDisguisedNamesLikeFilePhpJpgHidingDangerous")}
              isSelected={policy.blockDoubleExtensions}
              onChange={(checked) =>
                setPolicy((current) => ({ ...current, blockDoubleExtensions: checked }))
              }
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <NumberField
              description={t("admin.policy.uploadsPerUserPerMinute0Unlimited")}
              error={fieldErrors.uploadRateLimitPerUserPerMinute}
              label={t("admin.policy.userUploadRateLimitMin")}
              min={0}
              step={1}
              value={policy.uploadRateLimitPerUserPerMinute}
              onChange={(value) =>
                setPolicy((current) => ({
                  ...current,
                  uploadRateLimitPerUserPerMinute: value ?? 0,
                }))
              }
            />
            <NumberField
              description={t("admin.policy.uploadsPerIpPerMinute0Unlimited")}
              error={fieldErrors.uploadRateLimitPerIpPerMinute}
              label={t("admin.policy.ipUploadRateLimitMin")}
              min={0}
              step={1}
              value={policy.uploadRateLimitPerIpPerMinute}
              onChange={(value) =>
                setPolicy((current) => ({
                  ...current,
                  uploadRateLimitPerIpPerMinute: value ?? 0,
                }))
              }
            />
            <NumberField
              description={t("admin.policy.shareDownloadsPerIpPerMinute0Unlimited")}
              error={fieldErrors.shareDownloadRateLimitPerIpPerMinute}
              label={t("admin.policy.shareDownloadRateLimitMin")}
              min={0}
              step={1}
              value={policy.shareDownloadRateLimitPerIpPerMinute}
              onChange={(value) =>
                setPolicy((current) => ({
                  ...current,
                  shareDownloadRateLimitPerIpPerMinute: value ?? 0,
                }))
              }
            />
          </div>

          <Field
            description={t("admin.policy.blockTheseExtensionsWithDotSeparateWithCommaSpac")}
            error={fieldErrors.blockedExtensions}
            examples={[
              {
                label: t("admin.policy.commonRiskyTypes"),
                value: ".exe,.bat,.cmd,.com,.msi,.scr,.ps1,.vbs",
              },
              {
                label: t("admin.policy.scriptTypes"),
                value: ".sh,.bash,.js,.php",
              },
            ]}
            hint={t("field.commaOrNewline")}
            label={t("admin.policy.blockedExtensionsDenylist")}
            multiline
            name="blockedExtensions"
            rows={3}
            value={blockedText}
            onChange={(event) => setBlockedText(event.target.value)}
          />
          <Field
            description={t("admin.policy.blankNoLimitOnlyTheseExtensionsMayUploadDenylist")}
            error={fieldErrors.allowedExtensions}
            examples={[
              { label: t("admin.policy.imagesOnly"), value: ".jpg,.jpeg,.png,.webp,.gif" },
              { label: t("admin.policy.officeDocuments"), value: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx" },
              { label: t("admin.policy.imagesPdf"), value: ".jpg,.png,.webp,.pdf" },
            ]}
            hint={t("field.leaveBlankNoLimit")}
            label={t("admin.policy.allowedExtensionsAllowlist")}
            multiline
            name="allowedExtensions"
            rows={3}
            value={allowedExtText}
            onChange={(event) => setAllowedExtText(event.target.value)}
          />
          <Field
            description={t("admin.policy.blankNoLimitAllowedMimePrefixesOnlyEGImage")}
            error={fieldErrors.allowedMimePrefixes}
            examples={[
              { label: t("admin.policy.imagesOnly"), value: "image/" },
              { label: t("admin.policy.imagesPdf"), value: "image/\napplication/pdf" },
              { label: t("admin.policy.documentTypes"), value: "application/pdf\ntext/\napplication/msword" },
            ]}
            hint={t("field.leaveBlankNoLimit")}
            label={t("admin.policy.allowedMimePrefixesAllowlist")}
            multiline
            name="allowedMimePrefixes"
            rows={3}
            value={mimeText}
            onChange={(event) => setMimeText(event.target.value)}
          />
        </Card.Content>
      </Card>

      <Card className="border border-border shadow-sm" variant="secondary">
        <Card.Header className="border-b border-border px-6 py-5">
          <Card.Title>{t("admin.settings.maintenanceTitle")}</Card.Title>
          <p className="mt-1 text-sm text-muted">{t("admin.settings.maintenanceDescription")}</p>
        </Card.Header>
        <Card.Content className="flex flex-col gap-5 p-6">
          <PolicySwitch
            label={t("admin.policy.enableMaintenanceMode")}
            description={t("admin.policy.readOnlyBrowseAndDownloadStillWork")}
            isSelected={policy.maintenanceMode}
            onChange={(checked) => setPolicy((current) => ({ ...current, maintenanceMode: checked }))}
          />
          <Field
            description={t("admin.policy.messageShownWhenWritesFailDuringMaintenanceMode")}
            error={fieldErrors.maintenanceMessage}
            examples={[
              { label: t("admin.policy.standardMaintenance"), value: t("admin.policy.systemMaintenancePleaseTryAgainLater") },
              { label: t("admin.policy.upgradeNotice"), value: t("admin.policy.storageUpgradeInProgressExpectedBackWithin30Minu") },
            ]}
            label={t("admin.policy.maintenanceMessage")}
            name="maintenanceMessage"
            value={policy.maintenanceMessage}
            onChange={(event) =>
              setPolicy((current) => ({ ...current, maintenanceMessage: event.target.value }))
            }
          />
        </Card.Content>
      </Card>

      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="secondary" onPress={applyDefaults}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t("admin.settings.restoreDefaults")}
        </Button>
        <Button isDisabled={pending} type="button" variant="primary" onPress={() => void save()}>
          {pending ? <Spinner color="current" size="sm" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          {t("admin.settings.savePolicy")}
        </Button>
      </div>
    </div>
  );
}
