"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Card, Spinner } from "@heroui/react";
import { Download, FileText, LockKeyhole, ShieldCheck } from "lucide-react";
import { useState } from "react";

import { Field } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError } from "@/lib/client/api-error";
import { triggerDownload } from "@/lib/client/download";
import { formatBytes, formatDate } from "@/lib/format";

export function PublicSharePanel({
  token,
  fileName,
  sizeBytes,
  mimeType,
  passwordProtected,
  expiresAt,
  maxDownloads,
  downloadCount,
  createdBy,
  initiallyUnlocked,
}: {
  token: string;
  fileName: string;
  sizeBytes: string;
  mimeType: string;
  passwordProtected: boolean;
  expiresAt: string | null;
  maxDownloads: number | null;
  downloadCount: number;
  createdBy: string;
  initiallyUnlocked?: boolean;
}) {
  const { t } = useI18n();

  const [unlocked, setUnlocked] = useState(
    initiallyUnlocked ?? !passwordProtected,
  );
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function unlock() {
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const response = await fetch(`/api/share/${encodeURIComponent(token)}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("share.publicPanel.unlockFailed"));
        setError(parsed.summary);
        return;
      }
      setUnlocked(true);
      // Stay on detail page after unlock; user clicks download deliberately.
    } catch {
      setError(t("common.networkErrorRetry"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="w-full max-w-xl overflow-hidden border border-border bg-white shadow-xl" variant="secondary">
      <div className="border-b border-border bg-white px-6 py-7">
        <span className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-3xl bg-accent text-accent-foreground shadow-sm">
          {passwordProtected && !unlocked ? (
            <LockKeyhole className="h-6 w-6" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          )}
        </span>
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">Shared object</p>
        <h1 className="mt-2 break-all text-3xl font-bold tracking-tight text-foreground">{fileName}</h1>
        <p className="mt-2 text-sm text-muted">{t("share.publicPanel.sharedBy", { name: createdBy })}</p>
      </div>

      <Card.Content className="space-y-5 p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-white px-4 py-3">
            <p className="text-xs text-muted">{t("field.size")}</p>
            <p className="mt-1 font-semibold">{formatBytes(sizeBytes)}</p>
          </div>
          <div className="rounded-2xl border border-border bg-white px-4 py-3">
            <p className="text-xs text-muted">{t("field.type")}</p>
            <p className="mt-1 truncate font-semibold">{mimeType}</p>
          </div>
          <div className="rounded-2xl border border-border bg-white px-4 py-3">
            <p className="text-xs text-muted">{t("field.downloads")}</p>
            <p className="mt-1 font-semibold">
              {downloadCount}
              {maxDownloads !== null ? ` / ${maxDownloads}` : ""}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-white px-4 py-3">
            <p className="text-xs text-muted">{t("field.expiresAt")}</p>
            <p className="mt-1 font-semibold">{expiresAt ? formatDate(expiresAt) : t("unit.noExpiry")}</p>
          </div>
        </div>

        {!unlocked ? (
          <div className="space-y-4 rounded-2xl border border-border bg-white p-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <FileText className="h-4 w-4 text-accent" aria-hidden="true" />
              {t("share.publicPanel.passwordProtected")}
            </div>
            <Field
              autoComplete="current-password"
              label={t("field.sharePassword")}
              name="password"
              placeholder={t("share.publicPanel.enterAccessPassword")}
              isRequired
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
            <Button
              fullWidth
              isDisabled={pending}
              size="lg"
              type="button"
              variant="primary"
              onPress={() => {
                void unlock();
              }}
            >
              {pending ? <Spinner color="current" size="sm" /> : null}
              {t("share.publicPanel.verifyAccess")}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
            <Button
              fullWidth
              size="lg"
              type="button"
              variant="primary"
              onPress={() => triggerDownload(`/api/share/${encodeURIComponent(token)}/download`)}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t("share.publicPanel.downloadFile")}
            </Button>
            <p className="text-center text-xs text-muted">
              {t("share.publicPanel.detailHint")}
            </p>
          </div>
        )}
      </Card.Content>
    </Card>
  );
}
