export const DEFAULT_PAGE_SIZE = 20;
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

export type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];

export function parsePositiveInt(value: string | undefined | null, fallback: number) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.floor(n);
}

export function parsePage(value: string | undefined | null) {
  return parsePositiveInt(value, 1);
}

export function parsePageSize(value: string | undefined | null, fallback: PageSize = DEFAULT_PAGE_SIZE) {
  const n = parsePositiveInt(value, fallback);
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(n) ? (n as PageSize) : fallback;
}

export function paginationOffset(page: number, pageSize: number) {
  return (Math.max(page, 1) - 1) * pageSize;
}

export function totalPages(total: number, pageSize: number) {
  if (total <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

export function clampPage(page: number, total: number, pageSize: number) {
  const max = totalPages(total, pageSize);
  return Math.min(Math.max(page, 1), max);
}

export function pageWindow(current: number, total: number, radius = 2) {
  const pages: number[] = [];
  const start = Math.max(1, current - radius);
  const end = Math.min(total, current + radius);
  for (let i = start; i <= end; i += 1) pages.push(i);
  return pages;
}

export function rangeLabel(page: number, pageSize: number, total: number) {
  if (total <= 0) return "0 条";
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  return `${start}-${end} / ${total}`;
}
