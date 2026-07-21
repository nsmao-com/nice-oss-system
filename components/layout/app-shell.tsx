"use client";

import { Button, Spinner } from "@heroui/react";
import {
  Activity,
  BookOpen,
  Boxes,
  Download,
  Files,
  Gauge,
  HardDrive,
  Link2,
  LogOut,
  Menu,
  Search,
  Settings,
  Settings2,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { Brand } from "@/components/brand";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { useI18n } from "@/components/i18n/locale-provider";
import { SoftTooltip } from "@/components/ui/soft-tooltip";
import { initials } from "@/lib/format";
import { pathCrumbKeys } from "@/lib/i18n/translate";
import type { MessageKey } from "@/lib/i18n/messages/zh";
import { cn } from "@/lib/utils";

type ShellUser = {
  displayName: string;
  username: string;
  role: "ADMIN" | "USER";
  avatarUrl?: string | null;
};

const primaryNavigation = [
  { href: "/", labelKey: "nav.overview", icon: Gauge, exact: true },
  { href: "/buckets", labelKey: "nav.buckets", icon: Boxes },
  { href: "/objects", labelKey: "nav.objects", icon: Files },
  { href: "/trash", labelKey: "nav.trash", icon: Trash2 },
  { href: "/shares", labelKey: "nav.shares", icon: Link2 },
  { href: "/downloads", labelKey: "nav.downloads", icon: Download },
  { href: "/activity", labelKey: "nav.activity", icon: Activity },
  { href: "/docs", labelKey: "nav.docs", icon: BookOpen },
] as const;

const adminNavigation = [
  { href: "/admin/storage", labelKey: "nav.adminStorage", icon: HardDrive },
  { href: "/admin/users", labelKey: "nav.adminUsers", icon: Users },
  { href: "/admin/settings", labelKey: "nav.adminSettings", icon: Settings2 },
  { href: "/admin/audit", labelKey: "nav.adminAudit", icon: ShieldCheck },
] as const;

function NavIconButton({
  active,
  label,
  onPress,
  children,
  tooltipSide = "right",
}: {
  active?: boolean;
  label: string;
  onPress: () => void;
  children: React.ReactNode;
  tooltipSide?: "top" | "bottom" | "left" | "right";
}) {
  return (
    <SoftTooltip content={label} placement={tooltipSide}>
      <button
        aria-label={label}
        className={cn(
          "flex h-11 w-11 items-center justify-center rounded-2xl transition-all duration-200",
          active
            ? "bg-[#2a3340] text-white shadow-[0_8px_18px_rgba(42,51,64,0.22)] scale-[1.02]"
            : "text-[#7a8494] hover:bg-white hover:text-[#2a3340] hover:shadow-[0_6px_14px_rgba(28,36,48,0.08)]",
        )}
        type="button"
        onClick={onPress}
      >
        {children}
      </button>
    </SoftTooltip>
  );
}

function IconRail({
  user,
  onNavigate,
}: {
  user: ShellUser;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useI18n();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const reduceMotion = useReducedMotion();

  async function logout() {
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  function go(href: string) {
    router.push(href);
    onNavigate?.();
  }

  return (
    <div className="flex h-full w-24 flex-col items-center py-4">
      <button
        aria-label="Nice OSS"
        className="mb-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2a3340] text-sm font-bold text-white shadow-[0_8px_18px_rgba(42,51,64,0.22)]"
        type="button"
        onClick={() => go("/")}
      >
        N
      </button>

      <nav className="flex min-h-0 w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto overflow-x-hidden px-3 py-3">
        {primaryNavigation.map((item, index) => {
          const active =
            "exact" in item && item.exact ? pathname === item.href : pathname.startsWith(item.href);
          const Icon = item.icon;
          const label = t(item.labelKey);
          const button = (
            <NavIconButton active={active} label={label} onPress={() => go(item.href)}>
              <Icon className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
            </NavIconButton>
          );
          if (reduceMotion) {
            return <div key={item.href}>{button}</div>;
          }
          return (
            <motion.div
              key={item.href}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.03, duration: 0.25 }}
            >
              {button}
            </motion.div>
          );
        })}

        {user.role === "ADMIN" ? (
          <>
            <div className="my-1 h-px w-8 bg-[#d7dce5]" />
            {adminNavigation.map((item, index) => {
              const active = pathname.startsWith(item.href);
              const Icon = item.icon;
              const label = t(item.labelKey);
              const button = (
                <NavIconButton active={active} label={label} onPress={() => go(item.href)}>
                  <Icon className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
                </NavIconButton>
              );
              if (reduceMotion) {
                return <div key={item.href}>{button}</div>;
              }
              return (
                <motion.div
                  key={item.href}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.12 + index * 0.03, duration: 0.25 }}
                >
                  {button}
                </motion.div>
              );
            })}
          </>
        ) : null}
      </nav>

      <div className="mt-auto flex shrink-0 flex-col items-center gap-2.5 px-3 pt-2">
        <NavIconButton label={t("nav.account")} onPress={() => go("/account")}>
          <Settings className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
        </NavIconButton>
        <SoftTooltip content={t("nav.logout")} placement="right">
          <button
            aria-label={t("nav.logout")}
            className="flex h-11 w-11 items-center justify-center rounded-2xl text-[#7a8494] transition hover:bg-white hover:text-[#2a3340] hover:shadow-[0_6px_14px_rgba(28,36,48,0.08)]"
            disabled={isLoggingOut}
            type="button"
            onClick={() => void logout()}
          >
            {isLoggingOut ? (
              <Spinner color="current" size="sm" />
            ) : (
              <LogOut className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
            )}
          </button>
        </SoftTooltip>
        <SoftTooltip content={`${user.displayName} · ${t("nav.account")}`} placement="right">
          <button
            aria-label={user.displayName}
            className="mt-1 flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-[#2a3340] text-xs font-bold text-white shadow-[0_8px_18px_rgba(42,51,64,0.22)] transition hover:-translate-y-0.5"
            type="button"
            onClick={() => go("/account")}
          >
            {user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt={user.displayName} className="h-full w-full object-cover" src={user.avatarUrl} />
            ) : (
              initials(user.displayName)
            )}
          </button>
        </SoftTooltip>
      </div>
    </div>
  );
}

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const crumbs = useMemo(
    () => pathCrumbKeys(pathname).map((key: MessageKey) => t(key)),
    [pathname, t],
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const reduceMotion = useReducedMotion();

  return (
    <div className="h-[100dvh] max-h-[100dvh] overflow-hidden bg-[var(--background)] p-3 sm:p-4 lg:p-5">
      <motion.div
        className="mx-auto flex h-full max-h-full max-w-[1680px] overflow-hidden rounded-[2.1rem] bg-[var(--shell-stage)] shadow-[0_24px_70px_rgba(28,36,48,0.14)]"
        initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.992 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      >
        <aside className="hidden h-full shrink-0 lg:block">
          <IconRail user={user} />
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-4 sm:px-6 lg:px-7">
            <div className="flex min-w-0 items-center gap-3">
              <SoftTooltip content={t("nav.open")} placement="bottom">
                <Button
                  aria-label={t("nav.open")}
                  className="lg:hidden"
                  isIconOnly
                  size="sm"
                  type="button"
                  variant="secondary"
                  onPress={() => setMobileOpen(true)}
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </Button>
              </SoftTooltip>
              <div className="min-w-0">
                <p className="truncate text-[0.78rem] text-muted">
                  {crumbs.map((item, index) => (
                    <span key={`${item}-${index}`}>
                      {index > 0 ? <span className="mx-1.5 text-[#b0b8c4]">/</span> : null}
                      <span className={index === crumbs.length - 1 ? "font-semibold text-foreground" : ""}>
                        {item}
                      </span>
                    </span>
                  ))}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <form
                className="relative hidden min-w-[16rem] md:block lg:min-w-[22rem]"
                onSubmit={(event) => {
                  event.preventDefault();
                  const q = query.trim();
                  router.push(q ? `/objects?q=${encodeURIComponent(q)}` : "/objects");
                }}
              >
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  className="h-11 w-full rounded-full border border-transparent bg-white pl-10 pr-4 text-sm text-foreground shadow-[0_1px_2px_rgba(28,36,48,0.04)] outline-none transition placeholder:text-muted focus:border-[#d9dee7] focus:shadow-[0_8px_20px_rgba(28,36,48,0.08)]"
                  placeholder={t("shell.searchPlaceholder")}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </form>
              <LanguageSwitcher />
              <SoftTooltip
                content={user.role === "ADMIN" ? t("shell.sessionAdmin") : t("shell.sessionUser")}
                placement="bottom"
              >
                <div className="hidden h-11 items-center rounded-full bg-white px-3.5 text-xs font-semibold text-muted shadow-[0_1px_2px_rgba(28,36,48,0.04)] sm:inline-flex">
                  {user.role === "ADMIN" ? t("shell.roleAdmin") : t("shell.roleUser")}
                </div>
              </SoftTooltip>
            </div>
          </header>

          <main className="stage-scroll min-h-0 min-w-0 flex-1 overflow-auto px-4 pb-10 pt-2 sm:px-6 sm:pb-12 lg:px-7 lg:pb-14">
            <div className="pb-2 sm:pb-4">{children}</div>
          </main>
        </div>
      </motion.div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label={t("nav.close")}
            className="absolute inset-0 bg-[#1c2430]/35 backdrop-blur-sm"
            type="button"
            onClick={() => setMobileOpen(false)}
          />
          <motion.aside
            className="absolute inset-y-0 left-0 w-24 bg-[var(--shell-stage)] shadow-2xl"
            initial={reduceMotion ? false : { x: -24, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ duration: 0.22 }}
          >
            <IconRail user={user} onNavigate={() => setMobileOpen(false)} />
            <Button
              aria-label={t("nav.close")}
              className="absolute right-2 top-3"
              isIconOnly
              size="sm"
              type="button"
              variant="ghost"
              onPress={() => setMobileOpen(false)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </motion.aside>
        </div>
      ) : null}

      <div className="sr-only">
        <Brand href="/" />
      </div>
    </div>
  );
}
