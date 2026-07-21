import { UserRole } from "@/generated/prisma/enums";
import { authenticateS3Request } from "@/lib/s3/auth";
import { db } from "@/lib/db";
import { s3OptionsResponse, S3_CORS_HEADERS, toS3OrJsonErrorResponse } from "@/lib/s3/http";
import { listBucketsXml, s3XmlResponse } from "@/lib/s3/xml";

export const runtime = "nodejs";

export async function OPTIONS() {
  return s3OptionsResponse();
}

export async function GET(request: Request) {
  try {
    const auth = await authenticateS3Request(request, "read");
    const buckets = await db.bucket.findMany({
      where: auth.user.role === UserRole.ADMIN ? {} : { ownerId: auth.user.id },
      orderBy: { createdAt: "asc" },
      select: { slug: true, createdAt: true },
    });

    const xml = listBucketsXml(
      buckets.map((bucket) => ({ name: bucket.slug, creationDate: bucket.createdAt })),
      {
        id: auth.user.id,
        displayName: auth.user.displayName || auth.user.username,
      },
    );

    return s3XmlResponse(xml, 200, S3_CORS_HEADERS);
  } catch (error) {
    return toS3OrJsonErrorResponse(error, true);
  }
}
