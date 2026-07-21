"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Modal, Spinner } from "@heroui/react";
import { Boxes, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Field } from "@/components/ui/field";
import { QuickExamples } from "@/components/ui/quick-examples";
import { StatusMessage } from "@/components/ui/status-message";
import { readApiError, type FieldErrors } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import type { MessageKey } from "@/lib/i18n/messages/zh";

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 63);
}

const BUCKET_PRESETS: ReadonlyArray<{
  labelKey: MessageKey;
  nameKey: MessageKey;
  slug: string;
  descriptionKey: MessageKey;
}> = [
  {
    labelKey: "bucket.create.productAssets",
    nameKey: "bucket.create.productAssets",
    slug: "product-assets",
    descriptionKey: "bucket.create.storeProductImagesMarketingAssetsAndDeliveryFile",
  },
  {
    labelKey: "bucket.create.userUploads",
    nameKey: "bucket.create.userUploads",
    slug: "user-uploads",
    descriptionKey: "bucket.create.storeRawFilesUploadedByEndUsers",
  },
  {
    labelKey: "bucket.create.backupArchive",
    nameKey: "bucket.create.backupArchive",
    slug: "backups",
    descriptionKey: "bucket.create.longTermBackupArchivePeriodicCleanupRecommended",
  },
];

export function CreateBucketDialog() {
  const { t } = useI18n();

  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState("");

  function reset() {
    setName("");
    setSlug("");
    setSlugTouched(false);
    setDescription("");
    setError(null);
    setFieldErrors({});
  }

  async function createBucket() {
    if (isPending) return;
    setError(null);
    setFieldErrors({});
    setIsPending(true);

    try {
      const response = await fetch("/api/buckets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, slug, description }),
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
      notifySuccess(t("bucket.create.bucketCreated"));
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setIsPending(false);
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
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t("bucket.create.trigger")}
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
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
                  <Boxes className="h-5 w-5" aria-hidden="true" />
                </div>
                <Modal.Heading>{t("bucket.create.modalTitle")}</Modal.Heading>
                <p className="mt-2 text-sm text-muted">{t("bucket.create.modalDescription")}</p>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4">
                <QuickExamples
                  items={BUCKET_PRESETS.map((preset) => ({
                    label: t(preset.labelKey),
                    onSelect: () => {
                      setName(t(preset.nameKey));
                      setSlug(preset.slug);
                      setSlugTouched(true);
                      setDescription(t(preset.descriptionKey));
                    },
                  }))}
                />
                <Field
                  description={t("bucket.create.humanFriendlyDisplayNameCanBeChangedAnytime")}
                  error={fieldErrors.name}
                  examples={[
                    { label: t("bucket.create.productAssets"), value: t("bucket.create.productAssets") },
                    { label: t("bucket.create.marketingAssets"), value: t("bucket.create.marketingAssets") },
                  ]}
                  label={t("field.name")}
                  name="name"
                  placeholder={t("bucket.create.eGProductAssets")}
                  isRequired
                  value={name}
                  onChange={(event) => {
                    const next = event.target.value;
                    setName(next);
                    if (!slugTouched) setSlug(slugify(next));
                  }}
                />
                <Field
                  description={t("bucket.create.globallyUniqueKeepStableAfterCreationLowercaseLe")}
                  error={fieldErrors.slug}
                  examples={[
                    { label: "product-assets", value: "product-assets" },
                    { label: "user-uploads", value: "user-uploads" },
                    { label: "cdn-static", value: "cdn-static" },
                  ]}
                  hint={t("bucket.create.363Characters")}
                  label={t("bucket.create.uniqueId")}
                  name="slug"
                  placeholder="product-assets"
                  isRequired
                  value={slug}
                  onChange={(event) => {
                    setSlugTouched(true);
                    setSlug(event.target.value.toLowerCase());
                  }}
                />
                <Field
                  description={t("bucket.create.optionalDescribePurposeForTeamAndAudit")}
                  error={fieldErrors.description}
                  examples={[
                    { label: t("bucket.create.productDelivery"), value: t("bucket.create.storeProductImagesMarketingAssetsAndDeliveryFile") },
                    { label: t("bucket.create.userUploads"), value: t("bucket.create.storeRawFilesUploadedByEndUsers") },
                  ]}
                  hint={t("field.optional")}
                  label={t("field.description")}
                  multiline
                  name="description"
                  placeholder={t("bucket.create.describeWhatThisBucketStores")}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
                {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
              </Modal.Body>
              <Modal.Footer>
                <Button type="button" variant="ghost" onPress={() => setIsOpen(false)}>
                  {t("common.cancel")}
                </Button>
                <Button
                  isDisabled={isPending}
                  type="button"
                  variant="primary"
                  onPress={() => {
                    void createBucket();
                  }}
                >
                  {isPending ? <Spinner color="current" size="sm" /> : null}
                  {isPending ? t("bucket.create.creating") : t("bucket.create.createBucket")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
}
