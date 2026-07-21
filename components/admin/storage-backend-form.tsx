"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Card, Spinner } from "@heroui/react";
import { Cloud, HardDrive, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { Field } from "@/components/ui/field";
import { QuickExamples } from "@/components/ui/quick-examples";
import { SelectField } from "@/components/ui/select-field";
import { StatusMessage } from "@/components/ui/status-message";
import { AppSwitch } from "@/components/ui/app-switch";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import type { StorageBackendPublic, StoragePresetId } from "@/lib/storage/backend-config";
import type { MessageKey } from "@/lib/i18n/messages/zh";

type PresetOption = {
  id: StoragePresetId;
  labelKey?: MessageKey;
  label?: string;
};

const PRESET_OPTIONS: readonly PresetOption[] = [
  { id: "local", labelKey: "admin.storageBackend.localDisk" },
  { id: "cloudflare_r2", label: "Cloudflare R2" },
  { id: "aliyun_oss", labelKey: "admin.storageBackend.alibabaCloudOss" },
  { id: "tencent_cos", labelKey: "admin.storageBackend.tencentCloudCos" },
  { id: "custom_s3", labelKey: "admin.storageBackend.customS3" },
];

const PRESET_HINTS: Record<StoragePresetId, MessageKey> = {
  local: "admin.storageBackend.filesStoredOnLocalDiskOssStorageRoot",
  cloudflare_r2: "admin.storageBackend.endpointExampleHttpsAccountidR2Cloudflarestorage",
  aliyun_oss: "admin.storageBackend.endpointExampleHttpsOssCnHangzhouAliyuncsCom",
  tencent_cos: "admin.storageBackend.endpointExampleHttpsCosApGuangzhouMyqcloudCom",
  custom_s3: "admin.storageBackend.anyS3CompatibleStorageEGMinioAwsS3",
};

type EndpointExample = { labelKey?: MessageKey; label?: string; value: string };

const ENDPOINT_EXAMPLES: Record<Exclude<StoragePresetId, "local">, EndpointExample[]> = {
  cloudflare_r2: [
    { labelKey: "admin.storageBackend.r2Endpoint", value: "https://xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.r2.cloudflarestorage.com" },
  ],
  aliyun_oss: [
    { labelKey: "admin.storageBackend.hangzhou", value: "https://oss-cn-hangzhou.aliyuncs.com" },
    { labelKey: "admin.storageBackend.shanghai", value: "https://oss-cn-shanghai.aliyuncs.com" },
  ],
  tencent_cos: [
    { labelKey: "admin.storageBackend.guangzhou", value: "https://cos.ap-guangzhou.myqcloud.com" },
    { labelKey: "admin.storageBackend.shanghai", value: "https://cos.ap-shanghai.myqcloud.com" },
  ],
  custom_s3: [
    { label: "MinIO", value: "http://127.0.0.1:9000" },
    { label: "AWS", value: "https://s3.us-east-1.amazonaws.com" },
  ],
};

export function StorageBackendForm({
  initial,
  locationDetail,
}: {
  initial: StorageBackendPublic;
  locationDetail: string;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [preset, setPreset] = useState<StoragePresetId>(initial.preset);
  const [displayName, setDisplayName] = useState(initial.displayName);
  const [rootPathHint, setRootPathHint] = useState(initial.rootPathHint);
  const [endpoint, setEndpoint] = useState(initial.s3.endpoint);
  const [region, setRegion] = useState(initial.s3.region);
  const [bucket, setBucket] = useState(initial.s3.bucket);
  const [accessKeyId, setAccessKeyId] = useState(initial.s3.accessKeyId);
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [forcePathStyle, setForcePathStyle] = useState(initial.s3.forcePathStyle);
  const [publicBaseUrl, setPublicBaseUrl] = useState(initial.s3.publicBaseUrl);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);

  const isS3 = preset !== "local";
  const hint = useMemo(() => t(PRESET_HINTS[preset]), [preset, t]);
  const presetOptions = useMemo(
    () =>
      PRESET_OPTIONS.map((option) => ({
        id: option.id,
        label: option.labelKey ? t(option.labelKey) : (option.label ?? option.id),
      })),
    [t],
  );
  const endpointExamples = useMemo(() => {
    if (preset === "local") return [];
    return ENDPOINT_EXAMPLES[preset].map((item) => ({
      label: item.labelKey ? t(item.labelKey) : (item.label ?? ""),
      value: item.value,
    }));
  }, [preset, t]);

  function applyPreset(next: StoragePresetId) {
    setPreset(next);
    const option = PRESET_OPTIONS.find((item) => item.id === next);
    if (option) setDisplayName(option.labelKey ? t(option.labelKey) : (option.label ?? ""));
    if (next === "cloudflare_r2") {
      setRegion("auto");
      setForcePathStyle(false);
    } else if (next === "aliyun_oss") {
      setRegion("oss-cn-hangzhou");
      setForcePathStyle(false);
    } else if (next === "tencent_cos") {
      setRegion("ap-guangzhou");
      setForcePathStyle(false);
    } else if (next === "custom_s3") {
      setForcePathStyle(true);
    }
  }

  async function save() {
    if (pending) return;
    setError(null);
    setFieldErrors({});
    setPending(true);
    try {
      const response = await fetch("/api/admin/storage-backend", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: isS3 ? "s3" : "local",
          preset,
          displayName,
          rootPathHint,
          s3: {
            endpoint,
            region,
            bucket,
            accessKeyId,
            secretAccessKey,
            forcePathStyle,
            publicBaseUrl,
          },
        }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.saveFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("action.saveFailed"), parsed.summary);
        return;
      }
      notifySuccess(t("admin.storageBackend.storageBackendUpdated"));
      setSecretAccessKey("");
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
    <Card className="border border-border shadow-sm" variant="secondary">
      <Card.Header className="border-b border-border px-5 py-4 sm:px-6 sm:py-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            {isS3 ? <Cloud className="h-4 w-4" aria-hidden="true" /> : <HardDrive className="h-4 w-4" aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <Card.Title>{t("admin.storage.title")}</Card.Title>
            <p className="mt-1 text-sm text-muted">{t("admin.storage.description")}</p>
          </div>
        </div>
      </Card.Header>
      <Card.Content className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="rounded-2xl border border-border/80 bg-[#f7f8fb] px-4 py-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">{t("admin.storage.currentLocation")}</p>
          <p className="mt-1 font-semibold">{initial.displayName}</p>
          <p className="mt-1 break-all font-mono text-xs text-muted">{locationDetail}</p>
        </div>

        <SelectField
          hint={hint}
          label={t("admin.storageBackend.storageProvider")}
          options={presetOptions}
          selectedKey={preset}
          onSelectionChange={(key) => applyPreset(key as StoragePresetId)}
        />

        <Field
          description={t("admin.storageBackend.adminDisplayNameOnlyDoesNotAffectStoragePaths")}
          error={fieldErrors.displayName}
          examples={[
            { label: t("admin.storageBackend.localDisk"), value: t("admin.storageBackend.localDisk") },
            { label: t("admin.storageBackend.productionR2"), value: t("admin.storageBackend.productionR2") },
            { label: t("admin.storageBackend.alibabaCloudOss"), value: t("admin.storageBackend.alibabaCloudOss") },
          ]}
          label={t("field.displayName")}
          name="displayName"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />

        {!isS3 ? (
          <Field
            description={t("admin.storageBackend.shownToAdminsOnlyActualPathIsStillOssStorageRoot")}
            error={fieldErrors.rootPathHint}
            examples={[
              { label: ".data", value: ".data" },
              { label: "/var/oss", value: "/var/oss" },
            ]}
            hint={t("admin.storageBackend.displayOnly")}
            label={t("admin.storageBackend.localPathHint")}
            name="rootPathHint"
            value={rootPathHint}
            onChange={(event) => setRootPathHint(event.target.value)}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2 flex flex-col gap-2">
              <Field
                description={hint}
                error={fieldErrors["s3.endpoint"]}
                examples={endpointExamples}
                label="Endpoint"
                name="endpoint"
                placeholder="https://..."
                value={endpoint}
                onChange={(event) => setEndpoint(event.target.value)}
              />
            </div>
            <Field
              description={t("admin.storageBackend.regionIdR2OftenUsesAutoMatchAliyunTencentEndpoin")}
              error={fieldErrors["s3.region"]}
              examples={
                preset === "cloudflare_r2"
                  ? [{ label: "auto", value: "auto" }]
                  : preset === "aliyun_oss"
                    ? [
                        { label: t("admin.storageBackend.hangzhou"), value: "oss-cn-hangzhou" },
                        { label: t("admin.storageBackend.shanghai"), value: "oss-cn-shanghai" },
                      ]
                    : preset === "tencent_cos"
                      ? [
                          { label: t("admin.storageBackend.guangzhou"), value: "ap-guangzhou" },
                          { label: t("admin.storageBackend.shanghai"), value: "ap-shanghai" },
                        ]
                      : [
                          { label: "us-east-1", value: "us-east-1" },
                          { label: "auto", value: "auto" },
                        ]
              }
              label="Region"
              name="region"
              value={region}
              onChange={(event) => setRegion(event.target.value)}
            />
            <Field
              description={t("admin.storageBackend.cloudBucketNameWhereObjectsAreStored")}
              error={fieldErrors["s3.bucket"]}
              examples={[
                { label: "nice-oss", value: "nice-oss" },
                { label: "prod-assets", value: "prod-assets" },
              ]}
              label="Bucket"
              name="bucket"
              value={bucket}
              onChange={(event) => setBucket(event.target.value)}
            />
            <Field
              description={t("admin.storageBackend.accessKeySecretidFromCloudConsole")}
              error={fieldErrors["s3.accessKeyId"]}
              label="Access Key ID"
              name="accessKeyId"
              placeholder="AKID..."
              value={accessKeyId}
              onChange={(event) => setAccessKeyId(event.target.value)}
            />
            <Field
              description={
                initial.s3.secretAccessKeySet
                  ? t("admin.storageBackend.secretSavedBlankKeepsCurrentNewValueReplacesIt")
                  : t("admin.storageBackend.enterSecretAccessKeyItWillNotBeShownAgainAfterSa")
              }
              error={fieldErrors["s3.secretAccessKey"]}
              hint={initial.s3.secretAccessKeySet ? t("admin.storageBackend.secretConfiguredBlankKeepsUnchanged") : t("admin.storageBackend.enterSecret")}
              label="Secret Access Key"
              name="secretAccessKey"
              type="password"
              value={secretAccessKey}
              onChange={(event) => setSecretAccessKey(event.target.value)}
            />
            <Field
              description={t("admin.storageBackend.optionalPublicUrlPrefixIfCdnCustomDomainIsConfig")}
              error={fieldErrors["s3.publicBaseUrl"]}
              examples={[
                { label: t("admin.storageBackend.cdnExample"), value: "https://cdn.example.com" },
                { label: t("admin.storageBackend.customDomain"), value: "https://files.example.com" },
              ]}
              hint={t("field.optional")}
              label="Public Base URL"
              name="publicBaseUrl"
              value={publicBaseUrl}
              onChange={(event) => setPublicBaseUrl(event.target.value)}
            />
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-white px-4 py-4 sm:col-span-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold">Force Path Style</p>
                <p className="mt-1 text-xs text-muted">{t("admin.storage.pathStyleHint")}</p>
                <QuickExamples
                  className="mt-2"
                  label={t("admin.storageBackend.recommended")}
                  items={[
                    {
                      label: t("admin.storageBackend.s3CompatibleEndpoint"),
                      onSelect: () => setForcePathStyle(true),
                    },
                    {
                      label: t("admin.storageBackend.cloudProviderConsole"),
                      onSelect: () => setForcePathStyle(false),
                    },
                  ]}
                />
              </div>
              <AppSwitch
                aria-label="Force Path Style"
                isSelected={forcePathStyle}
                onChange={setForcePathStyle}
              />
            </div>
          </div>
        )}

        {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

        <Button
          isDisabled={pending}
          type="button"
          variant="primary"
          onPress={() => {
            void save();
          }}
        >
          {pending ? <Spinner color="current" size="sm" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          {t("admin.storage.save")}
        </Button>
      </Card.Content>
    </Card>
  );
}
