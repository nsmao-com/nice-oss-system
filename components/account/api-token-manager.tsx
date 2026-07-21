"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Field } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { formatDate } from "@/lib/format";
import type { MessageKey } from "@/lib/i18n/messages/zh";

type TokenRow = {
  id: string;
  name: string;
  tokenPrefix: string;
  accessKeyId?: string | null;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

type CreatedCredentials = {
  accessKeyId: string;
  secretAccessKey: string;
};

const SCOPE_OPTIONS: ReadonlyArray<{ id: string; labelKey: MessageKey }> = [
  { id: "read", labelKey: "token.scopeRead" },
  { id: "write", labelKey: "token.scopeWrite" },
  { id: "share", labelKey: "share.label" },
];

export function ApiTokenManager() {
  const { t } = useI18n();

  const router = useRouter();
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [name, setName] = useState("default");
  const [scopes, setScopes] = useState<string[]>(["read", "write"]);
  const [expiresInDays, setExpiresInDays] = useState("90");
  const [createdCredentials, setCreatedCredentials] = useState<CreatedCredentials | null>(null);
  const [copiedField, setCopiedField] = useState<"accessKeyId" | "secretAccessKey" | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/account/tokens");
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.loadFailed"));
        setError(parsed.summary);
        return;
      }
      const payload = (await response.json()) as { tokens: TokenRow[] };
      setTokens(payload.tokens ?? []);
    } catch {
      setError(t("common.networkErrorRetry"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleScope(scope: string) {
    setScopes((current) =>
      current.includes(scope) ? current.filter((item) => item !== scope) : [...current, scope],
    );
  }

  async function createToken() {
    if (pending) return;
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const response = await fetch("/api/account/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          scopes,
          expiresInDays: expiresInDays.trim() ? Number(expiresInDays) : null,
        }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.createFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("common.createFailed"), parsed.summary);
        return;
      }
      const payload = (await response.json()) as {
        token?: { accessKeyId?: string; secretAccessKey?: string; secret?: string };
      };
      const accessKeyId = payload.token?.accessKeyId ?? "";
      const secretAccessKey = payload.token?.secretAccessKey ?? payload.token?.secret ?? "";
      setCreatedCredentials(accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : null);
      notifySuccess(t("token.tokenCreated"), t("token.copyTheFullSecretNow"));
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

  async function revoke(tokenId: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/account/tokens/${tokenId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.revokeFailed"));
        setError(parsed.summary);
        notifyError(t("action.revokeFailed"), parsed.summary);
        return;
      }
      notifySuccess(t("token.tokenRevoked"));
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

  async function copyField(field: "accessKeyId" | "secretAccessKey") {
    if (!createdCredentials) return;
    try {
      await navigator.clipboard.writeText(createdCredentials[field]);
      setCopiedField(field);
      notifySuccess(t("common.copied"));
      window.setTimeout(() => setCopiedField(null), 1400);
    } catch {
      notifyError(t("common.copyFailed"), t("common.clipboardDenied"));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">API Access Tokens</p>
          <p className="mt-0.5 text-xs text-muted">{t("account.token.usageHint")}</p>
        </div>
        <Button
          size="sm"
          type="button"
          variant="primary"
          onPress={() => {
            setCreatedCredentials(null);
            setError(null);
            setFieldErrors({});
            setName("default");
            setScopes(["read", "write"]);
            setExpiresInDays("90");
            setCreateOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t("account.token.createTrigger")}
        </Button>
      </div>

      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      {loading ? (
        <div className="flex min-h-28 items-center justify-center rounded-xl border border-border bg-white">
          <Spinner color="accent" size="sm" />
        </div>
      ) : tokens.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-white px-4 py-10 text-center text-sm text-muted">
          {t("account.token.empty")}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {tokens.map((token) => {
            const live = !token.revokedAt;
            return (
              <li
                key={token.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold">{token.name}</p>
                    <StatusChip
                      label={live ? t("status.active") : t("token.revoked")}
                      tone={live ? "success" : "default"}
                    />
                  </div>
                  <p className="mt-1 font-mono text-[0.7rem] text-muted tabular-nums">
                    {token.accessKeyId
                      ? `${t("docs.s3.accessKeyId")}: ${token.accessKeyId}`
                      : `${token.tokenPrefix}…`}{" "}
                    · {token.scopes.join(", ") || "—"}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {t("account.token.metaLine", {
                      created: formatDate(token.createdAt),
                      expiry: token.expiresAt
                        ? t("account.token.metaExpiry", { date: formatDate(token.expiresAt) })
                        : t("unit.neverExpiresSuffix"),
                      lastUsed: token.lastUsedAt
                        ? t("account.token.metaLastUsed", { date: formatDate(token.lastUsedAt) })
                        : "",
                    })}
                  </p>
                </div>
                {live ? (
                  <Button
                    isDisabled={pending}
                    size="sm"
                    type="button"
                    variant="danger-soft"
                    onPress={() => void revoke(token.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("action.revoke")}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        isOpen={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setCreatedCredentials(null);
        }}
      >
        <Modal.Backdrop>
          <Modal.Container placement="center" size="lg">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("account.token.createTitle")}</Modal.Heading>
                <p className="mt-2 text-sm text-muted">{t("account.token.createDescription")}</p>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4">
                {createdCredentials ? (
                  <>
                    <StatusMessage tone="success">{t("account.token.generated")}</StatusMessage>
                    <p className="text-sm text-muted">{t("docs.s3.credentialsOnceHint")}</p>
                    {(
                      [
                        ["accessKeyId", t("docs.s3.accessKeyId")],
                        ["secretAccessKey", t("docs.s3.secretAccessKey")],
                      ] as const
                    ).map(([field, label]) => (
                      <div className="rounded-xl border border-border bg-white p-4" key={field}>
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-xs font-semibold uppercase tracking-wider text-accent">{label}</p>
                          <Button
                            size="sm"
                            type="button"
                            variant="secondary"
                            onPress={() => void copyField(field)}
                          >
                            {copiedField === field ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedField === field ? t("common.copied") : t("common.copy")}
                          </Button>
                        </div>
                        <p className="mt-2 break-all font-mono text-sm">{createdCredentials[field]}</p>
                      </div>
                    ))}
                  </>
                ) : (
                  <>
                    <Field
                      description={t("token.distinguishTokenUsesEGCiScriptsPanel")}
                      error={fieldErrors.name}
                      examples={[
                        { label: "ci-deploy", value: "ci-deploy" },
                        { label: "local-script", value: "local-script" },
                        { label: "backup-job", value: "backup-job" },
                      ]}
                      label={t("field.name")}
                      name="name"
                      placeholder="ci-deploy"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                    <div>
                      <p className="mb-2 text-sm font-semibold">{t("account.token.scopesTitle")}</p>
                      <p className="mb-2 text-xs text-muted">{t("account.token.scopesHint")}</p>
                      <div className="flex flex-wrap gap-2">
                        {SCOPE_OPTIONS.map((scope) => {
                          const active = scopes.includes(scope.id);
                          return (
                            <Button
                              key={scope.id}
                              size="sm"
                              type="button"
                              variant={active ? "primary" : "secondary"}
                              onPress={() => toggleScope(scope.id)}
                            >
                              {t(scope.labelKey)}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                    <Field
                      description={t("token.countedFromCreationBlankMeansNoExpiryProductionS")}
                      error={fieldErrors.expiresInDays}
                      examples={[
                        { label: t("unit.days7"), value: "7" },
                        { label: t("unit.days30"), value: "30" },
                        { label: t("unit.days90"), value: "90" },
                        { label: t("unit.days365"), value: "365" },
                      ]}
                      hint={t("token.blankMeansNeverExpires")}
                      label={t("field.validDays")}
                      name="expiresInDays"
                      value={expiresInDays}
                      onChange={(event) => setExpiresInDays(event.target.value)}
                    />
                    {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
                  </>
                )}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setCreateOpen(false)}>
                  {createdCredentials ? t("common.done") : t("common.cancel")}
                </Button>
                {!createdCredentials ? (
                  <Button isDisabled={pending || !scopes.length} type="button" variant="primary" onPress={() => void createToken()}>
                    {pending ? <Spinner color="current" size="sm" /> : <KeyRound className="h-4 w-4" />}
                    {t("account.token.generate")}
                  </Button>
                ) : null}
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </div>
  );
}
