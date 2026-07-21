"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { Field } from "@/components/ui/field";
import { NumberField } from "@/components/ui/number-field";
import { PasswordStrength } from "@/components/ui/password-strength";
import { QuickExamples } from "@/components/ui/quick-examples";
import { SelectField } from "@/components/ui/select-field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { bytesUnitDescription } from "@/lib/format";
import type { MessageKey } from "@/lib/i18n/messages/zh";

const GB = 1024 ** 3;

const ROLE_OPTIONS: ReadonlyArray<{ id: string; labelKey: MessageKey }> = [
  { id: "USER", labelKey: "role.user" },
  { id: "ADMIN", labelKey: "role.admin" },
];

const USER_PRESETS: ReadonlyArray<{
  labelKey: MessageKey;
  username: string;
  displayName?: string;
  displayNameKey?: MessageKey;
  email: string;
  password: string;
  role: string;
  quotaGb: number;
}> = [
  {
    labelKey: "admin.user.create.demoUserAccount",
    username: "demo_user",
    displayNameKey: "admin.user.create.demoUser",
    email: "demo@example.com",
    password: "DemoPass1234",
    role: "USER",
    quotaGb: 10,
  },
  {
    labelKey: "admin.user.create.operationsAccount",
    username: "ops_alice",
    displayName: "Alice",
    email: "alice@example.com",
    password: "AlicePass1234",
    role: "USER",
    quotaGb: 50,
  },
];

export function CreateUserDialog() {
  const { t } = useI18n();

  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [role, setRole] = useState("USER");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [quotaGb, setQuotaGb] = useState<number | null>(10);

  const roleOptions = useMemo(
    () => ROLE_OPTIONS.map((option) => ({ id: option.id, label: t(option.labelKey) })),
    [t],
  );

  function reset() {
    setError(null);
    setFieldErrors({});
    setRole("USER");
    setUsername("");
    setDisplayName("");
    setEmail("");
    setPassword("");
    setQuotaGb(10);
  }

  async function createUser() {
    if (pending) return;
    setError(null);
    setFieldErrors({});
    setPending(true);

    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          displayName,
          email,
          password,
          role,
          storageQuotaBytes: Math.round((quotaGb ?? 0) * GB),
        }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.createFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("common.createFailed"), parsed.summary);
        return;
      }
      setIsOpen(false);
      reset();
      notifySuccess(t("admin.user.create.accountCreated"));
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
        type="button"
        variant="primary"
        onPress={() => {
          reset();
          setIsOpen(true);
        }}
      >
        <UserPlus className="h-4 w-4" aria-hidden="true" />
        {t("admin.user.createTrigger")}
      </Button>

      <Modal
        isOpen={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) reset();
        }}
      >
        <Modal.Backdrop>
          <Modal.Container placement="center" size="lg">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("admin.user.createTitle")}</Modal.Heading>
                <p className="mt-2 text-sm text-muted">{t("admin.user.createDescription")}</p>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4">
                <QuickExamples
                  items={USER_PRESETS.map((preset) => ({
                    label: t(preset.labelKey),
                    onSelect: () => {
                      setUsername(preset.username);
                      setDisplayName(
                        preset.displayNameKey ? t(preset.displayNameKey) : (preset.displayName ?? ""),
                      );
                      setEmail(preset.email);
                      setPassword(preset.password);
                      setRole(preset.role);
                      setQuotaGb(preset.quotaGb);
                    },
                  }))}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    description={t("admin.user.create.signInIdUsuallyUnchangedAfterCreationLettersDigi")}
                    error={fieldErrors.username}
                    examples={[
                      { label: "demo_user", value: "demo_user" },
                      { label: "ops_alice", value: "ops_alice" },
                    ]}
                    hint={t("admin.user.create.332Characters")}
                    label={t("admin.user.create.username")}
                    name="username"
                    placeholder="alice"
                    isRequired
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                  />
                  <Field
                    description={t("admin.user.create.uiDisplayNameMayIncludeNonAscii")}
                    error={fieldErrors.displayName}
                    examples={[
                      { label: t("admin.user.create.demoUser"), value: t("admin.user.create.demoUser") },
                      { label: "Alice", value: "Alice" },
                    ]}
                    label={t("field.displayNameShort")}
                    name="displayName"
                    placeholder="Alice"
                    isRequired
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                  />
                </div>
                <Field
                  description={t("admin.user.create.optionalForRecoveryNotificationsMustBeGloballyUn")}
                  error={fieldErrors.email}
                  examples={[
                    { label: "demo@", value: "demo@example.com" },
                    { label: "alice@", value: "alice@example.com" },
                  ]}
                  hint={t("field.optional")}
                  label={t("field.email")}
                  name="email"
                  placeholder="alice@example.com"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <Field
                  description={t("admin.user.create.firstSignInPasswordUserShouldChangeItImmediately")}
                  error={fieldErrors.password}
                  examples={[
                    { label: "DemoPass1234", value: "DemoPass1234" },
                    { label: "AlicePass1234", value: "AlicePass1234" },
                  ]}
                  hint={t("field.passwordRules")}
                  label={t("admin.user.create.initialPassword")}
                  name="password"
                  isRequired
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <PasswordStrength password={password} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField
                    error={fieldErrors.role}
                    hint={t("admin.user.create.adminsManageGlobalStorageAndAccounts")}
                    label={t("field.role")}
                    options={roleOptions}
                    selectedKey={role}
                    onSelectionChange={setRole}
                  />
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
                </div>
                <QuickExamples
                  label={t("admin.user.create.quotaExample")}
                  items={[
                    { label: "10 GB", onSelect: () => setQuotaGb(10) },
                    { label: "50 GB", onSelect: () => setQuotaGb(50) },
                    { label: "100 GB", onSelect: () => setQuotaGb(100) },
                    { label: "1 TB", onSelect: () => setQuotaGb(1024) },
                  ]}
                />
                {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setIsOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button isDisabled={pending} type="button" variant="primary" onPress={() => void createUser()}>
                  {pending ? <Spinner color="current" size="sm" /> : null}
                  {t("admin.user.createSubmit")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
