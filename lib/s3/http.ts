import { AppError, toErrorResponse } from "@/lib/http/errors";
import { wantsS3Xml } from "@/lib/s3/auth";
import { s3ErrorXml, s3XmlResponse } from "@/lib/s3/xml";

export function isS3Protocol(request: Request) {
  const auth = request.headers.get("authorization") || "";
  if (auth.startsWith("AWS4-HMAC-SHA256 ")) return true;
  return wantsS3Xml(request);
}

export const S3_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, HEAD, DELETE, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Content-MD5, Content-Length, x-amz-acl, x-amz-content-sha256, x-amz-date, x-amz-security-token, x-amz-user-agent",
  "Access-Control-Max-Age": "86400",
};

export function s3OptionsResponse() {
  return new Response(null, { status: 204, headers: S3_CORS_HEADERS });
}

function mapAppErrorToS3(error: AppError): { code: string; status: number } {
  switch (error.code) {
    case "BUCKET_NOT_FOUND":
      return { code: "NoSuchBucket", status: 404 };
    case "OBJECT_NOT_FOUND":
      return { code: "NoSuchKey", status: 404 };
    case "S3_SIGNATURE_MISMATCH":
      return { code: "SignatureDoesNotMatch", status: 403 };
    case "S3_SIGNATURE_INVALID":
    case "S3_ACCESS_DENIED":
    case "API_TOKEN_SCOPE_DENIED":
      return { code: "AccessDenied", status: error.status >= 400 ? error.status : 403 };
    case "S3_UNAUTHORIZED":
    case "INVALID_API_TOKEN":
    case "UNAUTHORIZED":
      return { code: "AccessDenied", status: 403 };
    default:
      return { code: "AccessDenied", status: error.status };
  }
}

export function toS3OrJsonErrorResponse(
  error: unknown,
  s3: boolean,
  resource?: string,
): Response {
  if (s3 && error instanceof AppError) {
    const mapped = mapAppErrorToS3(error);
    return s3XmlResponse(
      s3ErrorXml({ code: mapped.code, message: error.message, resource }),
      mapped.status,
      S3_CORS_HEADERS,
    );
  }
  return toErrorResponse(error);
}
