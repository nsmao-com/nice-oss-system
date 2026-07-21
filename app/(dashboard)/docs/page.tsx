import type { Metadata } from "next";

import { S3DocsPanel } from "@/components/docs/s3-docs-panel";
import { PageHeader } from "@/components/layout/page-header";
import { PageReveal } from "@/components/motion/page-reveal";
import { getTranslator } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return { title: t("page.docs.title") };
}

export default async function DocsPage() {
  const { t } = await getTranslator();

  return (
    <PageReveal>
      <PageHeader
        eyebrow="page.docs.eyebrow"
        title="page.docs.title"
        description="page.docs.description"
      />
      <div className="mt-6">
        <S3DocsPanel />
      </div>
      <p className="mt-4 text-xs text-muted">{t("docs.s3.bucketSlugHint")}</p>
    </PageReveal>
  );
}
