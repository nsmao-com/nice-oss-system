import { createHash, createHmac, timingSafeEqual } from "node:crypto";

function hmac(key: string | Buffer, data: string) {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: string | Buffer) {
  return createHash("sha256").update(data).digest("hex");
}

function encodeRfc3986(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function canonicalQueryString(url: URL) {
  const pairs: Array<[string, string]> = [];
  url.searchParams.forEach((value, key) => {
    if (key === "X-Amz-Signature") return;
    pairs.push([key, value]);
  });
  pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return pairs
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join("&");
}

export function parseAuthorizationHeader(header: string | null) {
  if (!header?.startsWith("AWS4-HMAC-SHA256 ")) return null;
  const rest = header.slice("AWS4-HMAC-SHA256 ".length);
  const parts = Object.fromEntries(
    rest.split(",").map((part) => {
      const idx = part.indexOf("=");
      return [part.slice(0, idx).trim(), part.slice(idx + 1).trim()];
    }),
  ) as Record<string, string>;

  const credential = parts.Credential;
  const signedHeaders = parts.SignedHeaders;
  const signature = parts.Signature;
  if (!credential || !signedHeaders || !signature) return null;

  const [accessKeyId, dateStamp, region, service, requestType] = credential.split("/");
  if (!accessKeyId || !dateStamp || !region || service !== "s3" || requestType !== "aws4_request") {
    return null;
  }

  return {
    accessKeyId,
    dateStamp,
    region,
    service,
    signedHeaders: signedHeaders.split(";"),
    signature,
  };
}

export function verifyAwsSigV4(input: {
  method: string;
  url: URL;
  headers: Headers;
  bodySha256: string;
  secretAccessKey: string;
  accessKeyId: string;
  amzDate: string;
  dateStamp: string;
  region: string;
  signedHeaders: string[];
  signature: string;
}) {
  const canonicalHeaders = input.signedHeaders
    .map((name) => {
      const value = input.headers.get(name);
      if (value == null) return null;
      return `${name}:${value.trim().replace(/\s+/g, " ")}\n`;
    })
    .join("");

  if (input.signedHeaders.some((name) => input.headers.get(name) == null)) {
    return false;
  }

  const canonicalRequest = [
    input.method.toUpperCase(),
    input.url.pathname || "/",
    canonicalQueryString(input.url),
    canonicalHeaders,
    input.signedHeaders.join(";"),
    input.bodySha256,
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    input.amzDate,
    `${input.dateStamp}/${input.region}/s3/aws4_request`,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${input.secretAccessKey}`, input.dateStamp);
  const kRegion = hmac(kDate, input.region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const expected = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  try {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(input.signature, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export { sha256Hex };
