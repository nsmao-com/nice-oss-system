"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Spinner } from "@heroui/react";
import { ImagePlus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { StatusMessage } from "@/components/ui/status-message";
import { readApiError } from "@/lib/client/api-error";
import { notifyError, notifySuccess } from "@/lib/client/notify";
import { initials } from "@/lib/format";

export function AvatarUploader({
  displayName,
  hasAvatar,
  avatarVersion,
}: {
  displayName: string;
  hasAvatar: boolean;
  avatarVersion: number;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    hasAvatar ? `/api/account/avatar?v=${avatarVersion}` : null,
  );

  async function upload(file: File) {
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/account/avatar", {
        method: "POST",
        body,
      });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("upload.failed"));
        setError(parsed.summary);
        notifyError(t("account.avatar.avatarUploadFailed"), parsed.summary);
        return;
      }
      const data = (await response.json()) as { avatarUrl?: string };
      setPreviewUrl(data.avatarUrl || `/api/account/avatar?v=${Date.now()}`);
      notifySuccess(t("account.avatar.avatarUpdated"));
      router.refresh();
    } catch {
      const message = t("common.networkErrorRetry");
      setError(message);
      notifyError(message);
    } finally {
      setPending(false);
    }
  }

  async function removeAvatar() {
    if (pending || !previewUrl) return;
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/account/avatar", { method: "DELETE" });
      if (!response.ok) {
        const parsed = await readApiError(response, t, t("common.deleteFailed"));
        setError(parsed.summary);
        notifyError(t("account.avatar.failedToDeleteAvatar"), parsed.summary);
        return;
      }
      setPreviewUrl(null);
      notifySuccess(t("account.avatar.avatarRemoved"));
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
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-3xl bg-accent text-accent-foreground shadow-sm">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt={displayName} className="h-full w-full object-cover" src={previewUrl} />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-2xl font-bold">
              {initials(displayName)}
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{t("account.avatar.title")}</p>
          <p className="mt-1 text-xs text-muted">{t("account.avatar.hint")}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              isDisabled={pending}
              size="sm"
              type="button"
              variant="primary"
              onPress={() => inputRef.current?.click()}
            >
              {pending ? <Spinner color="current" size="sm" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
              {previewUrl ? t("account.avatar.changeAvatar") : t("account.avatar.uploadAvatar")}
            </Button>
            {previewUrl ? (
              <Button
                isDisabled={pending}
                size="sm"
                type="button"
                variant="secondary"
                onPress={() => {
                  void removeAvatar();
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t("action.delete")}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      <input
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="sr-only"
        ref={inputRef}
        type="file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      {error ? <StatusMessage tone="error">{error}</StatusMessage> : null}
    </div>
  );
}
