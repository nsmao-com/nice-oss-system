import { translate, type TranslateValues } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/config";
import { DEFAULT_LOCALE } from "@/lib/i18n/config";
import type { MessageKey } from "@/lib/i18n/messages/zh";

export type AuditTranslator = (key: MessageKey | string, values?: TranslateValues) => string;

const AUDIT_ACTION_KEYS: Record<string, MessageKey> = {
  "installation.initialize": "audit.action.installation.initialize",
  "auth.login": "audit.action.auth.login",
  "auth.logout": "audit.action.auth.logout",
  "account.profile.update": "audit.action.account.profile.update",
  "account.avatar.upload": "audit.action.account.avatar.upload",
  "account.avatar.delete": "audit.action.account.avatar.delete",
  "account.password.change": "audit.action.account.password.change",
  "account.session.revoke": "audit.action.account.session.revoke",
  "account.session.revoke_others": "audit.action.account.session.revoke_others",
  "api_token.create": "audit.action.api_token.create",
  "api_token.revoke": "audit.action.api_token.revoke",
  "webhook.create": "audit.action.webhook.create",
  "webhook.update": "audit.action.webhook.update",
  "webhook.delete": "audit.action.webhook.delete",
  "admin.user.create": "audit.action.admin.user.create",
  "admin.user.update": "audit.action.admin.user.update",
  "admin.password.reset": "audit.action.admin.password.reset",
  "admin.settings.update": "audit.action.admin.settings.update",
  "admin.storage_backend.update": "audit.action.admin.storage_backend.update",
  "bucket.create": "audit.action.bucket.create",
  "bucket.update": "audit.action.bucket.update",
  "bucket.archive": "audit.action.bucket.archive",
  "bucket.restore": "audit.action.bucket.restore",
  "bucket.delete": "audit.action.bucket.delete",
  "bucket.empty": "audit.action.bucket.empty",
  "folder.create": "audit.action.folder.create",
  "object.upload": "audit.action.object.upload",
  "object.replace_deleted": "audit.action.object.replace_deleted",
  "object.rename": "audit.action.object.rename",
  "object.copy": "audit.action.object.copy",
  "object.fetch_url": "audit.action.object.fetch_url",
  "object.delete": "audit.action.object.delete",
  "object.bulk_delete": "audit.action.object.bulk_delete",
  "object.restore": "audit.action.object.restore",
  "object.purge": "audit.action.object.purge",
  "object.version.restore": "audit.action.object.version.restore",
  "objects.bulk_zip": "audit.action.objects.bulk_zip",
  "share.create": "audit.action.share.create",
  "share.revoke": "audit.action.share.revoke",
};

const RESOURCE_TYPE_KEYS: Record<string, MessageKey> = {
  system: "audit.resource.system",
  user: "audit.resource.user",
  account: "audit.resource.account",
  session: "audit.resource.session",
  api_token: "audit.resource.api_token",
  webhook: "audit.resource.webhook",
  bucket: "audit.resource.bucket",
  object: "audit.resource.object",
  share: "audit.resource.share",
  settings: "audit.resource.settings",
};

const ACTION_VERB_KEYS: Record<string, MessageKey> = {
  initialize: "audit.verb.initialize",
  login: "audit.verb.login",
  logout: "audit.verb.logout",
  create: "audit.verb.create",
  update: "audit.verb.update",
  delete: "audit.verb.delete",
  bulk_delete: "audit.verb.bulk_delete",
  restore: "audit.verb.restore",
  purge: "audit.verb.purge",
  archive: "audit.verb.archive",
  empty: "audit.verb.empty",
  upload: "audit.verb.upload",
  rename: "audit.verb.rename",
  copy: "audit.verb.copy",
  fetch_url: "audit.verb.fetch_url",
  replace_deleted: "audit.verb.replace_deleted",
  revoke: "audit.verb.revoke",
  revoke_others: "audit.verb.revoke_others",
  change: "audit.verb.change",
  reset: "audit.verb.reset",
  bulk_zip: "audit.verb.bulk_zip",
};

function defaultTranslator(locale: Locale = DEFAULT_LOCALE): AuditTranslator {
  return (key, values) => translate(locale, key, values);
}

function humanizeVerb(verb: string, t: AuditTranslator) {
  if (ACTION_VERB_KEYS[verb]) return t(ACTION_VERB_KEYS[verb]);
  const parts = verb.split("_").filter(Boolean);
  if (!parts.length) return verb;
  return parts.map((part) => (ACTION_VERB_KEYS[part] ? t(ACTION_VERB_KEYS[part]) : part)).join("");
}

/** Human-readable label for audit action codes like `object.delete`. */
export function auditActionLabel(action: string, t?: AuditTranslator) {
  const tr = t ?? defaultTranslator();
  const normalized = action.trim();
  if (!normalized) return tr("audit.unknownAction");
  const mapped = AUDIT_ACTION_KEYS[normalized];
  if (mapped) return tr(mapped);

  const parts = normalized.split(".").filter(Boolean);
  if (parts.length >= 2) {
    const resourceKey = RESOURCE_TYPE_KEYS[parts[0]];
    const resource = resourceKey ? tr(resourceKey) : parts[0];
    const verb = humanizeVerb(parts.slice(1).join("_"), tr);
    return `${verb}${resource}`;
  }
  return humanizeVerb(normalized, tr) || normalized;
}

export function auditResourceTypeLabel(resourceType: string, t?: AuditTranslator) {
  const tr = t ?? defaultTranslator();
  const key = RESOURCE_TYPE_KEYS[resourceType];
  return key ? tr(key) : resourceType;
}

export function auditResourceLabel(
  resourceType: string,
  resourceId?: string | null,
  t?: AuditTranslator,
) {
  const typeLabel = auditResourceTypeLabel(resourceType, t);
  if (!resourceId) return typeLabel;
  return `${typeLabel} · ${resourceId.slice(0, 8)}`;
}

/** Prefer human summary; fall back to translated action label. */
export function auditPrimaryText(action: string, summary?: string | null, t?: AuditTranslator) {
  const text = summary?.trim();
  if (text) return text;
  return auditActionLabel(action, t);
}

export function createAuditTranslator(locale: Locale): AuditTranslator {
  return (key, values) => translate(locale, key, values);
}
