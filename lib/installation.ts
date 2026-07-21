import { db } from "@/lib/db";

export async function isInstalled() {
  const setting = await db.systemSetting.findUnique({
    where: { settingKey: "installation" },
    select: { settingKey: true },
  });

  if (setting) return true;
  return (await db.user.count()) > 0;
}
