import { ObjectStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";

export async function listBucketObjectKeys(input: {
  bucketId: string;
  prefix?: string;
  delimiter?: string;
  take?: number;
}) {
  const prefix = input.prefix ?? "";
  const delimiter = input.delimiter ?? "";
  const take = input.take ?? 1000;

  const objects = await db.storageObject.findMany({
    where: {
      bucketId: input.bucketId,
      status: ObjectStatus.ACTIVE,
      ...(prefix ? { objectKey: { startsWith: prefix } } : {}),
    },
    orderBy: { objectKey: "asc" },
    take,
  });

  if (delimiter !== "/") {
    return { objects, commonPrefixes: [] as string[] };
  }

  const commonPrefixSet = new Set<string>();
  const contents = [];

  for (const object of objects) {
    const remainder = prefix ? object.objectKey.slice(prefix.length) : object.objectKey;
    const slashIndex = remainder.indexOf("/");
    if (slashIndex >= 0) {
      commonPrefixSet.add(`${prefix}${remainder.slice(0, slashIndex + 1)}`);
    } else {
      contents.push(object);
    }
  }

  return { objects: contents, commonPrefixes: [...commonPrefixSet].sort() };
}
