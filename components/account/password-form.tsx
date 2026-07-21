"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Spinner } from "@heroui/react";
import { Shield } from "lucide-react";
import { useState } from "react";

import { Field } from "@/components/ui/field";
import { PasswordStrength } from "@/components/ui/password-strength";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";

export function PasswordForm() {
  const { t } = useI18n();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);

  async function changePassword() {
    if (pending) return;
    setError(null);
    setFieldErrors({});
    setPending(true);

    try {
      const response = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("account.password.updateFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("account.password.updateFailed"), parsed.summary);
        return;
      }
      notifySuccess(t("account.password.passwordUpdated"), t("account.password.otherSessionsHaveBeenSignedOut"));
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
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
      <div className="flex flex-col gap-4">
        <Field
          autoComplete="current-password"
          error={fieldErrors.currentPassword}
          label={t("account.password.currentPassword")}
          name="currentPassword"
          isRequired
          type="password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
        <Field
          autoComplete="new-password"
          error={fieldErrors.newPassword}
          hint={t("field.passwordRules")}
          label={t("field.newPassword")}
          name="newPassword"
          isRequired
          type="password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
        />
        <PasswordStrength password={newPassword} />
        <Field
          autoComplete="new-password"
          error={fieldErrors.confirmPassword}
          label={t("account.password.confirmNewPassword")}
          name="confirmPassword"
          isRequired
          type="password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
      </div>
      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
      <Button
        isDisabled={pending}
        type="button"
        variant="primary"
        onPress={() => {
          void changePassword();
        }}
      >
        {pending ? <Spinner color="current" size="sm" /> : <Shield className="h-4 w-4" aria-hidden="true" />}
        {t("account.password.update")}
      </Button>
    </div>
  );
}
