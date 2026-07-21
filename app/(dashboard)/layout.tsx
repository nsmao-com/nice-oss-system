import { AppShell } from "@/components/layout/app-shell";
import { requirePageUser } from "@/lib/auth/guards";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();

  return (
    <AppShell
      user={{
        displayName: user.displayName,
        username: user.username,
        role: user.role,
        avatarUrl: user.avatarKey ? `/api/account/avatar?v=${user.updatedAt.getTime()}` : null,
      }}
    >
      {children}
    </AppShell>
  );
}
