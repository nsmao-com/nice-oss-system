"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { FolderPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Field } from "@/components/ui/field";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";

export function CreateFolderDialog({
  bucketId,
  currentPrefix,
  disabled = false,
}: {
  bucketId: string;
  currentPrefix: string;
  disabled?: boolean;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function createFolder() {
    if (pending) return;
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const params = new URLSearchParams();
      if (currentPrefix) params.set("prefix", currentPrefix);
      const qs = params.toString();
      const response = await fetch(`/api/buckets/${bucketId}/folders${qs ? `?${qs}` : ""}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.createFailed"));
        setFieldErrors(parsed.fieldErrors);
        setError(parsed.summary);
        notifyError(t("common.createFailed"), parsed.summary);
        return;
      }
      notifySuccess(t("folder.create.folderCreated"));
      setIsOpen(false);
      setName("");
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
        isDisabled={disabled}
        size="sm"
        type="button"
        variant="secondary"
        onPress={() => {
          setError(null);
          setFieldErrors({});
          setIsOpen(true);
        }}
      >
        <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
        {t("folder.create.trigger")}
      </Button>

      <Modal isOpen={isOpen} onOpenChange={setIsOpen}>
        <Modal.Backdrop>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading>{t("folder.create.modalTitle")}</Modal.Heading>
                <p className="mt-1 text-sm text-muted">
                  {t("folder.create.underPrefix", { prefix: currentPrefix || t("field.root") })}
                </p>
              </Modal.Header>
              <Modal.Body>
                <Field
                  description={t("folder.create.doNotIncludeSlashesItWillBePlacedUnderTheCurrent")}
                  error={fieldErrors.name}
                  examples={[
                    { label: "docs", value: "docs" },
                    { label: "images", value: "images" },
                    { label: "archives", value: "archives" },
                  ]}
                  label={t("folder.create.folderName")}
                  name="name"
                  placeholder={t("folder.create.eGDocs")}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
                {error ? <StatusMessage className="mt-3" tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setIsOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button
                  isDisabled={pending || !name.trim()}
                  type="button"
                  variant="primary"
                  onPress={() => void createFolder()}
                >
                  {pending ? <Spinner color="current" size="sm" /> : null}
                  {t("action.create")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
