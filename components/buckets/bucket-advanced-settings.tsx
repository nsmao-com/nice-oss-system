"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Card, Spinner } from "@heroui/react";
import { Globe, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { AppSwitch } from "@/components/ui/app-switch";
import { Field } from "@/components/ui/field";
import { NumberField } from "@/components/ui/number-field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";

function linesToList(value: string) {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function listToLines(items: string[]) {
  return items.join("\n");
}

function PolicySwitch({
  label,
  description,
  isSelected,
  onChange,
}: {
  label: string;
  description: string;
  isSelected: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-white px-4 py-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        <p className="mt-1 text-xs text-muted">{description}</p>
      </div>
      <AppSwitch aria-label={label} isSelected={isSelected} onChange={onChange} />
    </div>
  );
}

export function BucketAdvancedSettings({
  bucketId,
  slug,
  initial,
}: {
  bucketId: string;
  slug: string;
  initial: {
    publicRead: boolean;
    versioningEnabled: boolean;
    corsOrigins: string[];
    refererAllowlist: string[];
    ipAllowlist: string[];
    trashRetentionDays: number | null;
  };
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [publicRead, setPublicRead] = useState(initial.publicRead);
  const [versioningEnabled, setVersioningEnabled] = useState(initial.versioningEnabled);
  const [corsText, setCorsText] = useState(listToLines(initial.corsOrigins));
  const [refererText, setRefererText] = useState(listToLines(initial.refererAllowlist));
  const [ipText, setIpText] = useState(listToLines(initial.ipAllowlist));
  const [trashRetentionDays, setTrashRetentionDays] = useState<number | null>(initial.trashRetentionDays);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const publicUrlHint = useMemo(() => {
    if (typeof window === "undefined") return `/p/${slug}/your-object-key`;
    return `${window.location.origin}/p/${slug}/your-object-key`;
  }, [slug]);

  async function save() {
    if (pending) return;
    setPending(true);
    setError(null);
    setFieldErrors({});

    const payload = {
      publicRead,
      versioningEnabled,
      corsOrigins: linesToList(corsText),
      refererAllowlist: linesToList(refererText),
      ipAllowlist: linesToList(ipText),
      trashRetentionDays,
    };

    try {
      const response = await fetch(`/api/buckets/${bucketId}`, {
        method: "PATCH",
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
      notifySuccess(t("bucket.advanced.advancedBucketSettingsSaved"));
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
      <Card.Header className="border-b border-border px-6 py-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <Globe className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <Card.Title>{t("bucket.advanced.title")}</Card.Title>
            <p className="mt-1 text-sm text-muted">{t("bucket.advanced.description")}</p>
          </div>
        </div>
      </Card.Header>
      <Card.Content className="flex flex-col gap-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <PolicySwitch
            label={t("bucket.advanced.publicRead")}
            description={t("bucket.advanced.allowAnonymousAccessViaPSlug")}
            isSelected={publicRead}
            onChange={setPublicRead}
          />
          <PolicySwitch
            label={t("bucket.advanced.versioning")}
            description={t("bucket.advanced.keepHistoryWhenOverwriting")}
            isSelected={versioningEnabled}
            onChange={setVersioningEnabled}
          />
        </div>

        {publicRead ? (
          <div className="rounded-2xl border border-border bg-white px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">{t("bucket.advanced.publicUrlExample")}</p>
            <p className="mt-2 break-all font-mono text-sm text-foreground">{publicUrlHint}</p>
          </div>
        ) : null}

        <Field
          error={fieldErrors.corsOrigins}
          hint={t("bucket.advanced.oneOriginPerLineEGHttpsExampleCom")}
          label={t("bucket.advanced.corsAllowedOrigins")}
          multiline
          name="corsOrigins"
          rows={4}
          value={corsText}
          onChange={(event) => setCorsText(event.target.value)}
        />
        <Field
          error={fieldErrors.refererAllowlist}
          hint={t("bucket.advanced.oneRefererPrefixOrDomainPerLine")}
          label={t("bucket.advanced.refererAllowlist")}
          multiline
          name="refererAllowlist"
          rows={3}
          value={refererText}
          onChange={(event) => setRefererText(event.target.value)}
        />
        <Field
          description={t("bucket.advanced.blankNoLimitOnlyTheseIpsCidrsMayAccessPublicObje")}
          error={fieldErrors.ipAllowlist}
          examples={[
            { label: t("field.singleIp"), value: "203.0.113.10" },
            { label: t("bucket.advanced.networkRange"), value: "10.0.0.0/8\n192.168.1.0/24" },
          ]}
          hint={t("bucket.advanced.oneIpv4OrCidrPerLine")}
          label={t("bucket.advanced.publicAccessIpAllowlist")}
          multiline
          name="ipAllowlist"
          rows={3}
          value={ipText}
          onChange={(event) => setIpText(event.target.value)}
        />
        <NumberField
          error={fieldErrors.trashRetentionDays}
          hint={t("bucket.advanced.blankUsesSystemDefault")}
          label={t("bucket.advanced.trashRetentionDays")}
          min={1}
          step={1}
          value={trashRetentionDays}
          onChange={(value) => setTrashRetentionDays(value ?? null)}
        />

        {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

        <div className="flex justify-end">
          <Button isDisabled={pending} type="button" variant="primary" onPress={() => void save()}>
            {pending ? <Spinner color="current" size="sm" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            {t("bucket.advanced.save")}
          </Button>
        </div>
      </Card.Content>
    </Card>
  );
}
