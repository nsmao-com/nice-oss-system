"use client";

import { useI18n } from "@/components/i18n/locale-provider";

import { ListBox, Pagination, Select } from "@heroui/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import {
  PAGE_SIZE_OPTIONS,
  pageWindow,
  rangeLabel,
  totalPages,
  type PageSize,
} from "@/lib/pagination";
import { cn } from "@/lib/utils";

export function TablePagination({
  page,
  pageSize,
  total,
  pageParam = "page",
  pageSizeParam = "pageSize",
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  pageParam?: string;
  pageSizeParam?: string;
  className?: string;
}) {
  const { t } = useI18n();

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const pages = totalPages(total, pageSize);
  const current = Math.min(Math.max(page, 1), pages);
  const windowPages = pageWindow(current, pages, 2);

  function go(nextPage: number, nextSize?: number) {
    const params = new URLSearchParams(searchParams.toString());
    const size = nextSize ?? pageSize;
    const max = totalPages(total, size);
    const safePage = Math.min(Math.max(nextPage, 1), max);

    if (safePage <= 1) params.delete(pageParam);
    else params.set(pageParam, String(safePage));

    if (size === 20) params.delete(pageSizeParam);
    else params.set(pageSizeParam, String(size));

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  }

  if (total <= 0) return null;

  return (
    <Pagination
      aria-label={t("table.paginationLabel")}
      className={cn("border-t border-border px-5 py-4 sm:px-6", className)}
      size="sm"
    >
      <Pagination.Summary className="gap-3">
        <span className="font-medium text-foreground tabular-nums">
          {rangeLabel(current, pageSize, total)}
        </span>
        <Select
          aria-label={t("table.pageSize")}
          className="w-[7.5rem]"
          isDisabled={pending}
          selectedKey={String(pageSize)}
          variant="secondary"
          onSelectionChange={(key) => {
            if (key == null) return;
            go(1, Number(key) as PageSize);
          }}
        >
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <ListBox.Item id={String(size)} key={size} textValue={t("table.itemsPerPage", { size })}>
                  {t("table.itemsPerPage", { size })}
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
      </Pagination.Summary>

      <Pagination.Content>
        <Pagination.Item>
          <Pagination.Previous
            aria-label={t("table.prevPage")}
            isDisabled={pending || current <= 1}
            onPress={() => go(current - 1)}
          >
            <Pagination.PreviousIcon />
          </Pagination.Previous>
        </Pagination.Item>

        {windowPages[0] > 1 ? (
          <>
            <Pagination.Item>
              <Pagination.Link
                isActive={current === 1}
                isDisabled={pending}
                onPress={() => go(1)}
              >
                1
              </Pagination.Link>
            </Pagination.Item>
            {windowPages[0] > 2 ? (
              <Pagination.Item>
                <Pagination.Ellipsis />
              </Pagination.Item>
            ) : null}
          </>
        ) : null}

        {windowPages.map((item) => (
          <Pagination.Item key={item}>
            <Pagination.Link
              isActive={item === current}
              isDisabled={pending}
              onPress={() => go(item)}
            >
              {item}
            </Pagination.Link>
          </Pagination.Item>
        ))}

        {windowPages[windowPages.length - 1] < pages ? (
          <>
            {windowPages[windowPages.length - 1] < pages - 1 ? (
              <Pagination.Item>
                <Pagination.Ellipsis />
              </Pagination.Item>
            ) : null}
            <Pagination.Item>
              <Pagination.Link
                isActive={current === pages}
                isDisabled={pending}
                onPress={() => go(pages)}
              >
                {pages}
              </Pagination.Link>
            </Pagination.Item>
          </>
        ) : null}

        <Pagination.Item>
          <Pagination.Next
            aria-label={t("table.nextPage")}
            isDisabled={pending || current >= pages}
            onPress={() => go(current + 1)}
          >
            <Pagination.NextIcon />
          </Pagination.Next>
        </Pagination.Item>
      </Pagination.Content>
    </Pagination>
  );
}
