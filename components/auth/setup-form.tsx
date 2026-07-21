"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Card, Spinner } from "@heroui/react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Field } from "@/components/ui/field";
import { PasswordStrength } from "@/components/ui/password-strength";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";

export function SetupForm() {
  const { t } = useI18n();

  const router = useRouter();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isPending, setIsPending] = useState(false);

  async function setup() {
    if (isPending) return;
    setError(null);
    setFieldErrors({});
    setIsPending(true);

    try {
      const response = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          displayName,
          email,
          password,
          confirmPassword,
        }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("setup.setupFailed"));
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
        <Card.Content className="grid gap-5 p-5 sm:grid-cols-2">
          <Field
            autoComplete="username"
            error={fieldErrors.username}
            hint={t("setup.332CharsLettersDigits")}
            label={t("setup.adminUsername")}
            name="username"
            placeholder={t("setup.eGAdmin")}
            isRequired
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <Field
            autoComplete="name"
            error={fieldErrors.displayName}
            label={t("field.displayName")}
            name="displayName"
            placeholder={t("setup.eGStorageAdmin")}
            isRequired
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
          <Field
            autoComplete="email"
            error={fieldErrors.email}
            label={t("field.email")}
            hint={t("field.optional")}
            name="email"
            placeholder="admin@example.com"
            type="email"
            value={email}
            wrapperClassName="sm:col-span-2"
            onChange={(event) => setEmail(event.target.value)}
          />
          <Field
            autoComplete="new-password"
            error={fieldErrors.password}
            label={t("setup.adminPassword")}
            hint={t("field.passwordRules")}
            name="password"
            placeholder={t("setup.setAStrongPassword")}
            isRequired
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Field
            autoComplete="new-password"
            error={fieldErrors.confirmPassword}
            label={t("setup.confirmPassword")}
            name="confirmPassword"
            placeholder={t("setup.reEnterPassword")}
            isRequired
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          <div className="sm:col-span-2">
            <PasswordStrength password={password} />
          </div>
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
          void setup();
        }}
      >
        {isPending ? <Spinner color="current" size="sm" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
        {isPending ? t("setup.creatingAdmin") : t("setup.finishSetup")}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}
