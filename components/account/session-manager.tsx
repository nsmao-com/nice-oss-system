"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Spinner } from "@heroui/react";
import { Laptop, MonitorSmartphone, ShieldOff, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { StatusChip } from "@/components/ui/status-chip";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type ApiErrorTranslator } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { formatDate } from "@/lib/format";

type SessionRow = {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
};

function summarizeUserAgent(userAgent: string | null, t: ApiErrorTranslator) {
  if (!userAgent) return t("account.session.unknownDevice");
  const ua = userAgent;
  if (/Edg\//i.test(ua)) return "Microsoft Edge";
  if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return "Google Chrome";
  if (/Firefox\//i.test(ua)) return "Mozilla Firefox";
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return "Safari";
  if (/Windows/i.test(ua)) return t("account.session.windowsClient");
  if (/Android/i.test(ua)) return t("account.session.androidDevice");
  if (/iPhone|iPad/i.test(ua)) return t("account.session.appleDevice");
  return ua.slice(0, 48);
}

export function SessionManager() {
  const { t } = useI18n();

  const router = useRouter();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/account/sessions", { method: "GET" });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("account.session.failedToLoadSessions"));
        setError(parsed.summary);
        return;
      }
      const payload = (await response.json()) as { sessions: SessionRow[] };
      setSessions(payload.sessions ?? []);
    } catch {
      setError(t("common.networkErrorRetry"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function revoke(sessionId: string) {
    if (pendingId) return;
    setPendingId(sessionId);
    setError(null);
    try {
      const response = await fetch(
        `/api/account/sessions?sessionId=${encodeURIComponent(sessionId)}`,
        { method: "DELETE", headers: { "Content-Type": "application/json" } },
      );
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.revokeFailed"));
        setError(parsed.summary);
        notifyError(t("action.revokeFailed"), parsed.summary);
        return;
      }
      notifySuccess(t("account.session.sessionRevoked"));
      await load();
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setPendingId(null);
    }
  }

  async function revokeOthers() {
    if (pendingId) return;
    setPendingId("others");
    setError(null);
    try {
      const response = await fetch("/api/account/sessions?others=1", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.revokeFailed"));
        setError(parsed.summary);
        notifyError(t("action.revokeFailed"), parsed.summary);
        return;
      }
      const payload = (await response.json()) as { revoked?: number };
      notifySuccess(t("account.session.revokedOthers", { count: payload.revoked ?? 0 }));
      await load();
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setPendingId(null);
    }
  }

  const otherCount = sessions.filter((item) => !item.current).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-foreground">{t("account.session.activeTitle")}</p>
          <p className="mt-0.5 text-xs text-muted">{t("account.session.activeHint")}</p>
        </div>
        <Button
          isDisabled={pendingId !== null || otherCount === 0}
          size="sm"
          type="button"
          variant="secondary"
          onPress={() => {
            void revokeOthers();
          }}
        >
          {pendingId === "others" ? (
            <Spinner color="current" size="sm" />
          ) : (
            <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {t("action.signOutOthers")}
        </Button>
      </div>

      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      {loading ? (
        <div className="flex min-h-28 items-center justify-center rounded-2xl border border-border bg-white">
          <Spinner color="accent" size="sm" />
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-white px-4 py-8 text-center text-sm text-muted">
          {t("account.session.empty")}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {sessions.map((session) => (
            <li
              key={session.id}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
                  {session.current ? (
                    <Laptop className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <MonitorSmartphone className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">
                      {summarizeUserAgent(session.userAgent, t)}
                    </p>
                    {session.current ? <StatusChip label={t("account.session.thisDevice")} tone="success" /> : null}
                  </div>
                  <p className="mt-1 font-mono text-[0.7rem] text-muted tabular-nums">
                    {t("account.session.lastActive", {
                      ip: session.ipAddress || t("account.session.unknownIp"),
                      date: formatDate(session.lastSeenAt),
                    })}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {t("account.session.createdExpires", {
                      created: formatDate(session.createdAt),
                      expires: formatDate(session.expiresAt),
                    })}
                  </p>
                </div>
              </div>
              {!session.current ? (
                <Button
                  className="shrink-0 self-start sm:self-center"
                  isDisabled={pendingId !== null}
                  size="sm"
                  type="button"
                  variant="danger"
                  onPress={() => {
                    void revoke(session.id);
                  }}
                >
                  {pendingId === session.id ? (
                    <Spinner color="current" size="sm" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {t("action.revoke")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
