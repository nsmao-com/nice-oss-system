import type { Metadata } from "next";

import { SystemSettingsForm } from "@/components/admin/system-settings-form";
import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import { StatTile } from "@/components/ui/panel";
import { requirePageAdmin } from "@/lib/auth/guards";
import { formatBytes } from "@/lib/format";
import { getTranslator } from "@/lib/i18n/server";
import { defaultSystemPolicy, getSystemPolicy } from "@/lib/system-policy";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.adminSettings.title") };
}

export default async function AdminSettingsPage() {
  const { t } = await getTranslator();
  await requirePageAdmin();
  const policy = await getSystemPolicy();
  const defaults = defaultSystemPolicy();

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.adminSettings.eyebrow"
        title="page.adminSettings.title"
        description="page.adminSettings.description"
      />

      <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label={t("page.adminSettings.statMaxUpload")}
          value={formatBytes(policy.maxUploadBytes)}
          hint={t("page.adminSettings.statMaxUploadHint")}
        />
        <StatTile
          label={t("page.adminSettings.statDefaultQuota")}
          value={formatBytes(policy.defaultUserQuotaBytes)}
          hint={t("page.adminSettings.statDefaultQuotaHint")}
        />
        <StatTile
          label={t("page.adminSettings.statMaxBuckets")}
          value={policy.maxBucketsPerUser}
          hint={t("page.adminSettings.statMaxBucketsHint")}
        />
        <StatTile
          label={t("page.adminSettings.statMaintenance")}
          value={
            policy.maintenanceMode
              ? t("page.adminSettings.statMaintenanceOn")
              : t("page.adminSettings.statMaintenanceOff")
          }
          hint={
            policy.maintenanceMode
              ? t("page.adminSettings.statMaintenanceOnHint")
              : t("page.adminSettings.statMaintenanceOffHint")
          }
        />
      </section>

      <div className="mt-6">
        <SystemSettingsForm defaults={defaults} initialPolicy={policy} />
      </div>
    </PageReveal>
  );
}
