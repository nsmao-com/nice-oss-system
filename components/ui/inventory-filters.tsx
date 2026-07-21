"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { Button, Input } from "@heroui/react";
import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { cn } from "@/lib/utils";

export type FilterOption = {
  value: string;
  label: string;
};

export function InventoryFilters({
  searchPlaceholder,
  searchParam = "q",
  statusParam = "status",
  statusOptions,
  className,
}: {
  searchPlaceholder?: string;
  searchParam?: string;
  statusParam?: string;
  statusOptions: FilterOption[];
  className?: string;
}) {
  const { t } = useI18n();
  const resolvedSearchPlaceholder = searchPlaceholder ?? t("filter.searchPlaceholder");

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const currentQuery = searchParams.get(searchParam) ?? "";
  const currentStatus = searchParams.get(statusParam) ?? statusOptions[0]?.value ?? "all";
  const [query, setQuery] = useState(currentQuery);

  useEffect(() => {
    setQuery(currentQuery);
  }, [currentQuery]);

  function pushParams(next: { q?: string; status?: string }) {
    const params = new URLSearchParams(searchParams.toString());
    const nextQuery = next.q !== undefined ? next.q : currentQuery;
    const nextStatus = next.status !== undefined ? next.status : currentStatus;

    if (nextQuery.trim()) params.set(searchParam, nextQuery.trim());
    else params.delete(searchParam);

    if (!nextStatus || nextStatus === statusOptions[0]?.value) {
      params.delete(statusParam);
    } else {
      params.set(statusParam, nextStatus);
    }

    // Filter changes always reset to first page.
    params.delete("page");

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname);
    });
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-border bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <form
        className="flex min-w-0 flex-1 items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          pushParams({ q: query });
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <Input
            aria-label={resolvedSearchPlaceholder}
            className="pl-9"
            fullWidth
            placeholder={resolvedSearchPlaceholder}
            value={query}
            variant="secondary"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Button isDisabled={isPending} type="submit" variant="primary">
          {t("filter.search")}
        </Button>
        {currentQuery || (currentStatus && currentStatus !== "all" && currentStatus !== statusOptions[0]?.value) ? (
          <Button
            isIconOnly
            type="button"
            variant="ghost"
            aria-label={t("filter.clear")}
            onPress={() => {
              setQuery("");
              pushParams({ q: "", status: "all" });
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : null}
      </form>

      <div className="flex flex-wrap items-center gap-2">
        {statusOptions.map((option) => {
          const active =
            option.value === currentStatus ||
            (!searchParams.get(statusParam) && option.value === (statusOptions[0]?.value ?? "all"));
          return (
            <Button
              key={option.value}
              size="sm"
              type="button"
              variant={active ? "primary" : "secondary"}
              onPress={() => pushParams({ status: option.value })}
            >
              {option.label}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
