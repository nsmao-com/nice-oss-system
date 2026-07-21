"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Plus, Trash2, Webhook } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { AppCheckbox } from "@/components/ui/app-checkbox";
import { Field } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { formatDate } from "@/lib/format";
import type { MessageKey } from "@/lib/i18n/messages/zh";

const EVENT_OPTIONS: ReadonlyArray<{ id: string; labelKey: MessageKey }> = [
  { id: "object.upload", labelKey: "webhook.objectUploaded" },
  { id: "object.delete", labelKey: "webhook.objectDeleted" },
  { id: "share.create", labelKey: "webhook.createShareLink" },
];

type WebhookRow = {
  id: string;
  name: string;
  url: string;
  events: string[];
  isActive: boolean;
  lastTriggeredAt: string | null;
  lastStatus: string | null;
  createdAt: string;
};

export function WebhookManager() {
  const { t } = useI18n();

  const router = useRouter();
  const [rows, setRows] = useState<WebhookRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["object.upload"]);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/account/webhooks");
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.loadFailed"));
        setError(parsed.summary);
        return;
      }
      const payload = (await response.json()) as { webhooks: WebhookRow[] };
      setRows(payload.webhooks ?? []);
    } catch {
      setError(t("common.networkErrorRetry"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleEvent(eventId: string) {
    setEvents((current) =>
      current.includes(eventId) ? current.filter((item) => item !== eventId) : [...current, eventId],
    );
  }

  function resetCreateForm() {
    setName("");
    setUrl("");
    setEvents(["object.upload"]);
    setCreatedSecret(null);
    setFieldErrors({});
    setError(null);
  }

  async function createWebhook() {
    if (pending) return;
    setPending(true);
    setFieldErrors({});
    setError(null);
    try {
      const response = await fetch("/api/account/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, url, events }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.createFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("common.createFailed"), parsed.summary);
        return;
      }
      const payload = (await response.json()) as { webhook?: { secret?: string } };
      setCreatedSecret(payload.webhook?.secret ?? null);
      notifySuccess(t("webhook.webhookCreated"));
      await load();
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setPending(false);
    }
  }

  async function removeWebhook(id: string) {
    setPending(true);
    try {
      const response = await fetch(`/api/account/webhooks/${id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.deleteFailed"));
        notifyError(t("common.deleteFailed"), parsed.summary);
        return;
      }
      notifySuccess(t("webhook.webhookDeleted"));
      await load();
      router.refresh();
    } catch {
      notifyError(t("common.networkErrorRetry"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">{t("account.webhook.description")}</p>
        <Button
          size="sm"
          type="button"
          variant="secondary"
          onPress={() => {
            resetCreateForm();
            setCreateOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t("account.webhook.createTrigger")}
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner size="md" />
        </div>
      ) : null}

      {!loading && error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      {!loading && !rows.length ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted">
          {t("account.webhook.empty")}
        </div>
      ) : null}

      {!loading
        ? rows.map((row) => (
            <div className="rounded-2xl border border-border bg-white px-4 py-4" key={row.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Webhook className="h-4 w-4 text-accent" aria-hidden="true" />
                    <p className="text-sm font-semibold">{row.name}</p>
                    <StatusChip label={row.isActive ? t("status.enabled") : t("status.disabled")} tone={row.isActive ? "success" : "default"} />
                  </div>
                  <p className="mt-2 break-all font-mono text-xs text-muted">{row.url}</p>
                  <p className="mt-2 text-xs text-muted">
                    {t("account.webhook.eventsLine", {
                      events: row.events.join(" · "),
                      date: formatDate(row.createdAt),
                    })}
                  </p>
                </div>
                <Button
                  isDisabled={pending}
                  size="sm"
                  type="button"
                  variant="danger-soft"
                  onPress={() => void removeWebhook(row.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("action.delete")}
                </Button>
              </div>
            </div>
          ))
        : null}

      <Modal
        isOpen={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) resetCreateForm();
        }}
      >
        <Modal.Backdrop>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{createdSecret ? t("webhook.webhookCreated") : t("webhook.newWebhook")}</Modal.Heading>
              </Modal.Header>
              {createdSecret ? (
                <>
                  <Modal.Body className="flex flex-col gap-3">
                    <StatusMessage tone="success">{t("account.webhook.secretWarning")}</StatusMessage>
                    <p className="break-all rounded-2xl border border-border bg-white p-4 font-mono text-sm">
                      {createdSecret}
                    </p>
                  </Modal.Body>
                  <Modal.Footer>
                    <Button type="button" variant="primary" onPress={() => setCreateOpen(false)}>
                      {t("common.done")}
                    </Button>
                  </Modal.Footer>
                </>
              ) : (
                <>
                  <Modal.Body className="flex flex-col gap-4">
                    <Field
                      description={t("webhook.shortRecognizableNameEGNotifyBot")}
                      error={fieldErrors.name}
                      examples={[
                        { label: t("webhook.notificationBot"), value: t("webhook.notificationBot") },
                        { label: t("webhook.uploadCallback"), value: t("webhook.uploadCallback") },
                      ]}
                      label={t("field.name")}
                      name="name"
                      placeholder={t("webhook.eGNotifyBot")}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                    <Field
                      description={t("webhook.mustBeAPublicHttpsUrlEventsArePostJson")}
                      error={fieldErrors.url}
                      examples={[
                        { label: t("webhook.exampleHooks"), value: "https://example.com/hooks/oss" },
                        { label: "webhook.site", value: "https://webhook.site/your-uuid" },
                      ]}
                      label={t("webhook.callbackUrl")}
                      name="url"
                      placeholder="https://example.com/hooks/oss"
                      value={url}
                      onChange={(event) => setUrl(event.target.value)}
                    />
                    <div className="rounded-2xl border border-border bg-white px-4 py-3">
                      <p className="text-sm font-semibold">{t("account.webhook.eventsTitle")}</p>
                      <p className="mt-1 text-xs text-muted">{t("account.webhook.eventsHint")}</p>
                      <div className="mt-3 flex flex-col gap-2">
                        {EVENT_OPTIONS.map((option) => (
                          <AppCheckbox
                            key={option.id}
                            isSelected={events.includes(option.id)}
                            label={t(option.labelKey)}
                            onChange={() => toggleEvent(option.id)}
                          />
                        ))}
                      </div>
                      {fieldErrors.events ? (
                        <p className="mt-2 text-xs text-danger">{fieldErrors.events}</p>
                      ) : null}
                    </div>
                    {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
                  </Modal.Body>
                  <Modal.Footer>
                    <Button type="button" variant="ghost" onPress={() => setCreateOpen(false)}>
                      {t("common.cancel")}
                    </Button>
                    <Button
                      isDisabled={pending || !events.length}
                      type="button"
                      variant="primary"
                      onPress={() => void createWebhook()}
                    >
                      {pending ? <Spinner color="current" size="sm" /> : null}
                      {t("action.create")}
                    </Button>
                  </Modal.Footer>
                </>
              )}
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </div>
  );
}
