import { Card } from "@heroui/react";
import {
  Fingerprint,
  KeyRound,
  Mail,
  MonitorSmartphone,
  Shield,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ApiTokenManager } from "@/components/account/api-token-manager";
import { AvatarUploader } from "@/components/account/avatar-uploader";
import { PasswordForm } from "@/components/account/password-form";
import { ProfileForm } from "@/components/account/profile-form";
import { SessionManager } from "@/components/account/session-manager";
import { WebhookManager } from "@/components/account/webhook-manager";
import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import { StatusChip } from "@/components/ui/status-chip";
import { ObjectStatus } from "@/generated/prisma/enums";
import { requirePageUser } from "@/lib/auth/guards";
import { listUserSessions } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatBytes, formatDate, initials } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.account.title") };
}

export default async function AccountPage() {
  const { t } = await getTranslator();
  const user = await requirePageUser();
  const [usage, sessions] = await Promise.all([
    db.storageObject.aggregate({
      where: { status: ObjectStatus.ACTIVE, bucket: { ownerId: user.id } },
      _sum: { sizeBytes: true },
      _count: { _all: true },
    }),
    listUserSessions(user.id),
  ]);
  const used = usage._sum.sizeBytes ?? BigInt(0);
  const quota = user.storageQuotaBytes;
  const percent = Number(quota) ? Math.min(100, (Number(used) / Number(quota)) * 100) : 0;
  const now = new Date();
  const passwordAgeDays = Math.max(
    0,
    Math.floor((now.getTime() - user.passwordChangedAt.getTime()) / (24 * 60 * 60 * 1000)),
  );

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.account.eyebrow"
        title="page.account.title"
        description="page.account.description"
      />

      <section className="mt-6 overflow-hidden rounded-3xl border border-border bg-white shadow-sm">
        <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center">
          <div className="flex min-w-0 items-start gap-4">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-accent text-lg font-bold text-accent-foreground shadow-sm sm:h-16 sm:w-16 sm:rounded-3xl sm:text-xl">
              {user.avatarKey ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  alt={user.displayName}
                  className="h-full w-full object-cover"
                  src={`/api/account/avatar?v=${user.updatedAt.getTime()}`}
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center">
                  {initials(user.displayName)}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-xl font-bold tracking-tight sm:text-2xl">
                  {user.displayName}
                </h2>
                <StatusChip
                  label={user.role === "ADMIN" ? t("role.admin") : t("page.account.roleUser")}
                  tone={user.role === "ADMIN" ? "accent" : "default"}
                />
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <InfoLine icon={<UserRound className="h-3.5 w-3.5" aria-hidden="true" />} label={t("field.username")} value={user.username} />
                <InfoLine
                  icon={<Mail className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("field.email")}
                  value={user.email || t("field.notSet")}
                />
                <InfoLine
                  icon={<MonitorSmartphone className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("page.account.activeSessions")}
                  value={t("common.deviceCount", { count: sessions.length })}
                />
                <InfoLine
                  icon={<Fingerprint className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("field.lastLogin")}
                  value={user.lastLoginAt ? formatDate(user.lastLoginAt) : "—"}
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border/80 bg-[#f7f8fb] px-4 py-4 sm:px-5">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted">{t("page.account.usedSpace")}</span>
              <span className="font-semibold tabular-nums">
                {formatBytes(used)} / {formatBytes(quota)}
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-accent/10">
              <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
            </div>
            <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-muted">
              <span>{t("page.account.objectCount", { count: usage._count._all })}</span>
              <span>{t("common.percentUsed", { percent: percent.toFixed(1) })}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-3">
        <SecurityTile
          icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
          label={t("page.account.securitySessions")}
          value={t("common.activeDeviceCount", { count: sessions.length })}
          hint={t("page.account.securitySessionsHint")}
        />
        <SecurityTile
          icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
          label={t("page.account.passwordAge")}
          value={
            passwordAgeDays === 0
              ? t("page.account.passwordUpdatedToday")
              : t("page.account.passwordUpdatedDays", { days: passwordAgeDays })
          }
          hint={t("page.account.passwordAgeHint")}
        />
        <SecurityTile
          icon={<Fingerprint className="h-4 w-4" aria-hidden="true" />}
          label={t("page.account.integrity")}
          value={t("page.account.integrityValue")}
          hint={t("page.account.integrityHint")}
        />
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-5">
          <AccountSection
            icon={<UserRound className="h-4 w-4" aria-hidden="true" />}
            title={t("page.account.profileTitle")}
            description={t("page.account.profileDescription")}
          >
            <div className="flex flex-col gap-6">
              <AvatarUploader
                avatarVersion={user.updatedAt.getTime()}
                displayName={user.displayName}
                hasAvatar={Boolean(user.avatarKey)}
              />
              <ProfileForm displayName={user.displayName} email={user.email} />
            </div>
          </AccountSection>

          <AccountSection
            icon={<Shield className="h-4 w-4" aria-hidden="true" />}
            title={t("page.account.passwordTitle")}
            description={t("page.account.passwordSectionDescription")}
          >
            <PasswordForm />
          </AccountSection>

          <AccountSection
            icon={<MonitorSmartphone className="h-4 w-4" aria-hidden="true" />}
            title={t("page.account.sessionsTitle")}
            description={t("page.account.sessionsDescription")}
          >
            <SessionManager />
          </AccountSection>
        </div>

        <div className="flex flex-col gap-5">
          <AccountSection
            icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
            title={t("page.account.tokensTitle")}
            description={t("page.account.tokensDescription")}
          >
            <ApiTokenManager />
          </AccountSection>

          <AccountSection
            icon={<Shield className="h-4 w-4" aria-hidden="true" />}
            title={t("page.account.webhooksTitle")}
            description={t("page.account.webhooksDescription")}
          >
            <WebhookManager />
          </AccountSection>
        </div>
      </div>
    </PageReveal>
  );
}

function AccountSection({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card className="border border-border shadow-sm" variant="secondary">
      <Card.Header className="border-b border-border px-5 py-4 sm:px-6 sm:py-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            {icon}
          </span>
          <div className="min-w-0">
            <Card.Title>{title}</Card.Title>
            <p className="mt-1 text-sm text-muted">{description}</p>
          </div>
        </div>
      </Card.Header>
      <Card.Content className="p-5 sm:p-6">{children}</Card.Content>
    </Card>
  );
}

function InfoLine({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border/70 bg-[#f7f8fb] px-3 py-2">
      <span className="text-accent">{icon}</span>
      <div className="min-w-0">
        <p className="text-[0.68rem] text-muted">{label}</p>
        <p className="truncate text-sm font-semibold">{value}</p>
      </div>
    </div>
  );
}

function SecurityTile({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-3xl border border-border bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">{label}</p>
          <p className="mt-1 text-sm font-bold text-foreground">{value}</p>
          <p className="mt-0.5 text-xs text-muted">{hint}</p>
        </div>
      </div>
    </div>
  );
}
