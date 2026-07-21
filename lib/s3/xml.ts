function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function s3XmlResponse(body: string, status = 200, headers?: HeadersInit) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/xml",
      ...headers,
    },
  });
}

export function s3ErrorXml(input: {
  code: string;
  message: string;
  resource?: string;
  requestId?: string;
}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Error>
  <Code>${escapeXml(input.code)}</Code>
  <Message>${escapeXml(input.message)}</Message>
  <Resource>${escapeXml(input.resource || "/")}</Resource>
  <RequestId>${escapeXml(input.requestId || "nice-oss")}</RequestId>
</Error>`;
}

export function listBucketsXml(
  buckets: Array<{ name: string; creationDate: Date }>,
  owner: { id: string; displayName: string },
) {
  const items = buckets
    .map(
      (bucket) => `  <Bucket>
    <Name>${escapeXml(bucket.name)}</Name>
    <CreationDate>${bucket.creationDate.toISOString()}</CreationDate>
  </Bucket>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<ListAllMyBucketsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Owner>
    <ID>${escapeXml(owner.id)}</ID>
    <DisplayName>${escapeXml(owner.displayName)}</DisplayName>
  </Owner>
  <Buckets>
${items}
  </Buckets>
</ListAllMyBucketsResult>`;
}

export function listObjectsV2Xml(input: {
  bucket: string;
  prefix: string;
  delimiter: string;
  maxKeys: number;
  isTruncated: boolean;
  nextContinuationToken?: string | null;
  keyCount: number;
  contents: Array<{ key: string; size: number; etag: string; lastModified: string }>;
  commonPrefixes: string[];
}) {
  const contents = input.contents
    .map(
      (item) => `  <Contents>
    <Key>${escapeXml(item.key)}</Key>
    <LastModified>${escapeXml(item.lastModified)}</LastModified>
    <ETag>&quot;${escapeXml(item.etag.replaceAll('"', ""))}&quot;</ETag>
    <Size>${item.size}</Size>
    <StorageClass>STANDARD</StorageClass>
  </Contents>`,
    )
    .join("\n");

  const prefixes = input.commonPrefixes
    .map((prefix) => `  <CommonPrefixes><Prefix>${escapeXml(prefix)}</Prefix></CommonPrefixes>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Name>${escapeXml(input.bucket)}</Name>
  <Prefix>${escapeXml(input.prefix)}</Prefix>
  <Delimiter>${escapeXml(input.delimiter)}</Delimiter>
  <MaxKeys>${input.maxKeys}</MaxKeys>
  <KeyCount>${input.keyCount}</KeyCount>
  <IsTruncated>${input.isTruncated ? "true" : "false"}</IsTruncated>
${input.nextContinuationToken ? `  <NextContinuationToken>${escapeXml(input.nextContinuationToken)}</NextContinuationToken>\n` : ""}${contents}
${prefixes}
</ListBucketResult>`;
}
