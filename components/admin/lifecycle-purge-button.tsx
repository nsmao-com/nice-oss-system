"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Spinner } from "@heroui/react";
import { Recycle } from "lucide-react";
import { useState } from "react";

import { StatusMessage } from "@/components/ui/status-message";
import { readApiError } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";

export function LifecyclePurgeButton() {
  const { t } = useI18n();

  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function purge() {
    if (pending) return;
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/lifecycle/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.purgeFailed"));
        notifyError(t("action.purgeFailed"), parsed.summary);
        return;
      }
      const payload = (await response.json()) as { purged?: number; scanned?: number };
      const count = payload.purged ?? 0;
      setMessage(t("admin.lifecycle.purgedMessage", { count }));
      notifySuccess(t("admin.lifecycle.lifecyclePurgeCompleted"), t("admin.lifecycle.purgedDetail", { count }));
    } catch {
      notifyError(t("common.networkErrorRetry"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-white px-4 py-4">
      <p className="text-sm font-semibold">{t("admin.lifecycle.title")}</p>
      <p className="mt-1 text-xs leading-5 text-muted">{t("admin.lifecycle.description")}</p>
      {message ? <StatusMessage className="mt-3" tone="success">{message}</StatusMessage> : null}
      <div className="mt-3">
        <Button isDisabled={pending} size="sm" type="button" variant="secondary" onPress={() => void purge()}>
          {pending ? <Spinner color="current" size="sm" /> : <Recycle className="h-3.5 w-3.5" aria-hidden="true" />}
          {t("admin.lifecycle.runNow")}
        </Button>
      </div>
    </div>
  );
}
