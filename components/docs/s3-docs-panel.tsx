"use client";

import { Button } from "@heroui/react";
import { BookOpen, Check, Copy } from "lucide-react";
import { useMemo, useState } from "react";

import { useI18n } from "@/components/i18n/locale-provider";
import { CopyButton } from "@/components/ui/copy-button";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { notifyError, notifySuccess } from "@/lib/client/notify";

function CodeBlock({ code, label }: { code: string; label: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      notifySuccess(t("common.copied"));
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      notifyError(t("common.copyFailed"), t("common.clipboardDenied"));
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-[#0f1419] text-white">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-white/70">{label}</p>
        <Button size="sm" type="button" variant="secondary" onPress={() => void copy()}>
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? t("common.copied") : t("common.copy")}
        </Button>
      </div>
      <pre className="overflow-x-auto p-4 text-[0.78rem] leading-6 text-white/90">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function ParamRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</p>
        <p className="mt-1 break-all font-mono text-sm text-foreground">{value}</p>
      </div>
      <CopyButton value={value} />
    </div>
  );
}

export function S3DocsPanel() {
  const { t } = useI18n();
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-domain.example";
  const endpoint = `${origin}/api/s3`;

  const jsExample = useMemo(
    () => `import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

const client = new S3Client({
  region: "us-east-1",
  endpoint: "${endpoint}",
  forcePathStyle: true,
  credentials: {
    accessKeyId: "NOSAXXXXXXXX",
    secretAccessKey: "YOUR_SECRET_ACCESS_KEY",
  },
});

await client.send(new PutObjectCommand({
  Bucket: "your-bucket-slug",
  Key: "folder/demo.txt",
  Body: "hello nice oss",
  ContentType: "text/plain",
}));

const obj = await client.send(new GetObjectCommand({
  Bucket: "your-bucket-slug",
  Key: "folder/demo.txt",
}));`,
    [endpoint],
  );

  const pyExample = useMemo(
    () => `import boto3

s3 = boto3.client(
    "s3",
    endpoint_url="${endpoint}",
    aws_access_key_id="NOSAXXXXXXXX",
    aws_secret_access_key="YOUR_SECRET_ACCESS_KEY",
    region_name="us-east-1",
)

s3.put_object(
    Bucket="your-bucket-slug",
    Key="folder/demo.txt",
    Body=b"hello nice oss",
    ContentType="text/plain",
)

print(s3.get_object(Bucket="your-bucket-slug", Key="folder/demo.txt")["Body"].read())`,
    [endpoint],
  );

  const cliExample = useMemo(
    () => `aws configure set default.s3.addressing_style path
aws --endpoint-url ${endpoint} s3 ls
aws --endpoint-url ${endpoint} s3 cp ./demo.txt s3://your-bucket-slug/folder/demo.txt
aws --endpoint-url ${endpoint} s3 cp s3://your-bucket-slug/folder/demo.txt ./demo.download.txt`,
    [endpoint],
  );

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          eyebrow={t("docs.s3.eyebrow")}
          title={t("docs.s3.paramsTitle")}
          description={t("docs.s3.paramsDescription")}
        />
        <div className="space-y-3 p-5">
          <ParamRow label={t("docs.s3.endpoint")} value={endpoint} />
          <ParamRow label={t("docs.s3.region")} value="us-east-1" />
          <ParamRow label={t("docs.s3.forcePathStyle")} value="true" />
          <ParamRow label={t("docs.s3.accessKeyId")} value={t("docs.s3.accessKeyPlaceholder")} />
          <ParamRow label={t("docs.s3.secretAccessKey")} value={t("docs.s3.secretKeyPlaceholder")} />
          <p className="text-sm text-muted">
            {t("docs.s3.createKeyHint")}{" "}
            <a className="font-semibold text-accent hover:underline" href="/account">
              {t("nav.account")}
            </a>
          </p>
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          eyebrow="SDK"
          title={t("docs.s3.examplesTitle")}
          description={t("docs.s3.examplesDescription")}
          actions={<BookOpen className="h-4 w-4 text-muted" aria-hidden="true" />}
        />
        <div className="space-y-4 p-5">
          <CodeBlock code={jsExample} label="JavaScript / @aws-sdk/client-s3" />
          <CodeBlock code={pyExample} label="Python / boto3" />
          <CodeBlock code={cliExample} label="AWS CLI" />
        </div>
      </Panel>

      <Panel>
        <PanelHeader eyebrow="API" title={t("docs.s3.opsTitle")} description={t("docs.s3.opsDescription")} />
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          {[
            ["ListBuckets", "GET /api/s3"],
            ["ListObjectsV2", "GET /api/s3/{bucket}?list-type=2"],
            ["PutObject", "PUT /api/s3/{bucket}/{key}"],
            ["GetObject", "GET /api/s3/{bucket}/{key}"],
            ["HeadObject", "HEAD /api/s3/{bucket}/{key}"],
            ["DeleteObject", "DELETE /api/s3/{bucket}/{key}"],
          ].map(([name, path]) => (
            <div className="rounded-xl border border-border bg-white px-4 py-3" key={name}>
              <p className="text-sm font-semibold">{name}</p>
              <p className="mt-1 font-mono text-xs text-muted">{path}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
