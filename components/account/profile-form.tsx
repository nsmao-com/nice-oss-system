"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Spinner } from "@heroui/react";
import { Save, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Field } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";

export function ProfileForm({
  displayName: initialDisplayName,
  email: initialEmail,
}: {
  displayName: string;
  email: string | null;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [email, setEmail] = useState(initialEmail ?? "");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);

  async function save() {
    if (pending) return;
    setError(null);
    setFieldErrors({});
    setPending(true);

    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, email }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.saveFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("action.saveFailed"), parsed.summary);
        return;
      }
      notifySuccess(t("account.profile.profileUpdated"));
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
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4">
        <Field
          autoComplete="name"
          error={fieldErrors.displayName}
          label={t("field.displayName")}
          name="displayName"
          isRequired
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
        <Field
          autoComplete="email"
          error={fieldErrors.email}
          hint={t("account.profile.optionalForRecoveryAndNotifications")}
          label={t("field.email")}
          name="email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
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
        {t("account.profile.save")}
      </Button>
      <p className="flex items-center gap-2 text-xs text-muted">
        <UserRound className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
        {t("account.profile.usernameLocked")}
      </p>
    </div>
  );
}
