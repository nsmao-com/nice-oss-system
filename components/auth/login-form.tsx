"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Card, Spinner } from "@heroui/react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Field } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";

export function LoginForm() {
  const { t } = useI18n();

  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isPending, setIsPending] = useState(false);

  async function login() {
    if (isPending) return;
    setError(null);
    setFieldErrors({});
    setIsPending(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("auth.login.signInFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setError(t("common.networkErrorRetry"));
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="mt-8 space-y-5">
      <Card className="border border-border/80" variant="secondary">
        <Card.Content className="flex flex-col gap-5 p-5">
          <Field
            autoComplete="username"
            error={fieldErrors.username}
            label={t("auth.login.account")}
            name="username"
            placeholder={t("auth.login.enterUsername")}
            isRequired
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <Field
            autoComplete="current-password"
            error={fieldErrors.password}
            label={t("field.password")}
            name="password"
            placeholder={t("auth.login.enterAccountCredentials")}
            isRequired
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Card.Content>
      </Card>

      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}

      <Button
        fullWidth
        isDisabled={isPending}
        size="lg"
        type="button"
        variant="primary"
        onPress={() => {
          void login();
        }}
      >
        {isPending ? <Spinner color="current" size="sm" /> : <LockKeyhole className="h-4 w-4" aria-hidden="true" />}
        {isPending ? t("auth.verifying") : t("auth.login.enterConsole")}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
