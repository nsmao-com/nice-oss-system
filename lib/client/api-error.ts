import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config";
import { isMessageKey, translate, type TranslateValues } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/messages/zh";

export type FieldErrors = Record<string, string>;

export type ApiErrorPayload = {
  error?: string;
  code?: string;
  details?: Array<{ path?: string; message?: string }>;
};

export type ApiErrorTranslator = (key: MessageKey | string, values?: TranslateValues) => string;

const FIELD_LABEL_KEYS: Record<string, MessageKey> = {
  username: "field.username",
  displayName: "field.displayName",
  email: "field.email",
  password: "field.password",
  confirmPassword: "field.confirmPassword",
  currentPassword: "field.currentPassword",
  newPassword: "field.newPassword",
  name: "field.name",
  slug: "field.slug",
  description: "field.description",
  objectKey: "field.objectKey",
  label: "field.label",
  expiresAt: "field.expiresAt",
  maxDownloads: "field.maxDownloads",
  role: "field.role",
  status: "field.status",
  storageQuotaBytes: "field.storageQuota",
  quotaGb: "field.storageQuota",
};

function resolveTranslator(t?: ApiErrorTranslator, locale?: Locale): ApiErrorTranslator {
  if (t) return t;
  const loc = locale ?? DEFAULT_LOCALE;
  return (key, values) => translate(loc, key, values);
}

function translateApiCode(
  code: string | undefined,
  t: ApiErrorTranslator,
  values?: TranslateValues,
): string | null {
  if (!code) return null;
  const key = `api.error.${code}`;
  if (!isMessageKey(key)) return null;
  return t(key, values);
}

function normalizeArgs(
  tOrFallback?: ApiErrorTranslator | string,
  fallback?: string,
): { t?: ApiErrorTranslator; fallback?: string } {
  if (typeof tOrFallback === "function") {
    return { t: tOrFallback, fallback };
  }
  return { t: undefined, fallback: tOrFallback ?? fallback };
}

export function parseApiError(
  payload: ApiErrorPayload,
  tOrFallback?: ApiErrorTranslator | string,
  fallback?: string,
) {
  const args = normalizeArgs(tOrFallback, fallback);
  const tr = resolveTranslator(args.t);
  const fallbackText = args.fallback ?? tr("common.operationFailed");
  const fieldErrors: FieldErrors = {};
  const messages: string[] = [];

  for (const issue of payload.details ?? []) {
    const path = issue.path?.trim() || "";
    const message = issue.message?.trim() || tr("common.invalidFormat");
    if (path && !fieldErrors[path]) {
      fieldErrors[path] = message;
    }
    const labelKey = FIELD_LABEL_KEYS[path];
    const label = labelKey ? tr(labelKey) : path || tr("field.generic");
    messages.push(path ? `${label}${tr("common.colon")}${message}` : message);
  }

  const fromCode = translateApiCode(payload.code, tr);
  const summary =
    messages.length > 0
      ? messages.slice(0, 4).join(tr("common.semicolon"))
      : fromCode || payload.error?.trim() || fallbackText;

  return { summary, fieldErrors, code: payload.code };
}

export async function readApiError(
  response: Response,
  tOrFallback?: ApiErrorTranslator | string,
  fallback?: string,
) {
  const args = normalizeArgs(tOrFallback, fallback);
  const tr = resolveTranslator(args.t);
  const fallbackText = args.fallback ?? tr("common.operationFailed");
  try {
    const payload = (await response.json()) as ApiErrorPayload;
    return parseApiError(payload, tr, fallbackText);
  } catch {
    return { summary: fallbackText, fieldErrors: {} as FieldErrors, code: undefined };
  }
}

export function translateErrorCode(
  code: string | undefined,
  t: ApiErrorTranslator,
  fallback?: string,
  values?: TranslateValues,
) {
  return translateApiCode(code, t, values) ?? fallback ?? t("common.operationFailed");
}
