"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Settings2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { Field } from "@/components/ui/field";
import { NumberField } from "@/components/ui/number-field";
import { SelectField } from "@/components/ui/select-field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { bytesUnitDescription, formatBytes } from "@/lib/format";
import type { MessageKey } from "@/lib/i18n/messages/zh";

const GB = 1024 ** 3;

const ROLE_OPTIONS: ReadonlyArray<{ id: string; labelKey: MessageKey }> = [
  { id: "USER", labelKey: "role.user" },
  { id: "ADMIN", labelKey: "role.admin" },
];

const STATUS_OPTIONS: ReadonlyArray<{ id: string; labelKey: MessageKey }> = [
  { id: "ACTIVE", labelKey: "status.enabled" },
  { id: "DISABLED", labelKey: "status.disabled" },
];

export function UserRowActions({
  user,
}: {
  user: {
    id: string;
    username: string;
    displayName: string;
    email: string | null;
    role: "ADMIN" | "USER";
    status: "ACTIVE" | "DISABLED";
    storageQuotaBytes: string;
  };
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [role, setRole] = useState(user.role);
  const [status, setStatus] = useState(user.status);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email ?? "");
  const [quotaGb, setQuotaGb] = useState<number | null>(Number(user.storageQuotaBytes) / GB);
  const [password, setPassword] = useState("");

  const roleOptions = useMemo(
    () => ROLE_OPTIONS.map((option) => ({ id: option.id, label: t(option.labelKey) })),
    [t],
  );
  const statusOptions = useMemo(
    () => STATUS_OPTIONS.map((option) => ({ id: option.id, label: t(option.labelKey) })),
    [t],
  );

  function hydrate() {
    setRole(user.role);
    setStatus(user.status);
    setDisplayName(user.displayName);
    setEmail(user.email ?? "");
    setQuotaGb(Number(user.storageQuotaBytes) / GB);
    setPassword("");
    setError(null);
    setFieldErrors({});
  }

  async function saveUser() {
    if (pending) return;
    setError(null);
    setFieldErrors({});
    setPending(true);

    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          email,
          role,
          status,
          storageQuotaBytes: Math.round((quotaGb ?? 0) * GB),
          ...(password ? { password } : {}),
        }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("action.updateFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("action.updateFailed"), parsed.summary);
        return;
      }
      setOpen(false);
      notifySuccess(t("admin.user.accountUpdated"));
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
    <>
      <Button
        size="sm"
        type="button"
        variant="secondary"
        onPress={() => {
          hydrate();
          setOpen(true);
        }}
      >
        <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
        {t("action.manage")}
      </Button>

      <Modal isOpen={open} onOpenChange={setOpen}>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="lg">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("admin.user.manageTitle")}</Modal.Heading>
                <p className="mt-2 text-sm text-muted">
                  {t("admin.user.manageDescription", {
                    username: user.username,
                    quota: formatBytes(user.storageQuotaBytes),
                  })}
                </p>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4">
                <Field
                  error={fieldErrors.displayName}
                  label={t("field.displayNameShort")}
                  name="displayName"
                  isRequired
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                />
                <Field
                  error={fieldErrors.email}
                  hint={t("field.optional")}
                  label={t("field.email")}
                  name="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField
                    error={fieldErrors.role}
                    label={t("field.role")}
                    options={roleOptions}
                    selectedKey={role}
                    onSelectionChange={(key) => setRole(key as "ADMIN" | "USER")}
                  />
                  <SelectField
                    error={fieldErrors.status}
                    label={t("field.status")}
                    options={statusOptions}
                    selectedKey={status}
                    onSelectionChange={(key) => setStatus(key as "ACTIVE" | "DISABLED")}
                  />
                </div>
                <NumberField
                  description={bytesUnitDescription(Math.round((quotaGb ?? 0) * GB), "GB")}
                  error={fieldErrors.storageQuotaBytes}
                  hint={t("unit.gb")}
                  label={t("field.storageQuota")}
                  min={0}
                  step={0.1}
                  isRequired
                  value={quotaGb}
                  onChange={setQuotaGb}
                />
                <Field
                  error={fieldErrors.password}
                  hint={t("field.leaveBlankUnchanged")}
                  label={t("action.resetPassword")}
                  name="password"
                  placeholder={t("field.newPassword")}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button isDisabled={pending} type="button" variant="primary" onPress={() => void saveUser()}>
                  {pending ? <Spinner color="current" size="sm" /> : null}
                  {t("action.save")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
