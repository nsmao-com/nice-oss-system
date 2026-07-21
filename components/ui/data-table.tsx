import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/**
 * Plain HTML data table — avoids HeroUI compound Table header quirks
 * (rounded secondary header cards, RSC static-property issues).
 * Style targets a clean admin/panel look suitable for dense inventories.
 */
export function DataTable({
  "aria-label": ariaLabel,
  children,
  className,
  minWidthClassName = "min-w-[720px]",
}: {
  "aria-label": string;
  children: ReactNode;
  className?: string;
  minWidthClassName?: string;
}) {
  return (
    <div className={cn("w-full overflow-x-auto", className)}>
      <table
        aria-label={ariaLabel}
        className={cn("w-full border-collapse text-left text-sm", minWidthClassName)}
      >
        {children}
      </table>
    </div>
  );
}

export function TableHeader({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <thead className={cn("border-b border-[#eef1f6] bg-[#fbfcfe]", className)}>
      <tr>{children}</tr>
    </thead>
  );
}

export function TableColumn({
  children,
  className,
  id,
  isRowHeader: _isRowHeader,
  ...props
}: {
  children: ReactNode;
  className?: string;
  id?: string;
  /** Kept for call-site compatibility with the previous HeroUI Table API. */
  isRowHeader?: boolean;
} & Omit<ThHTMLAttributes<HTMLTableCellElement>, "id" | "className" | "children">) {
  return (
    <th
      id={id}
      scope="col"
      className={cn(
        "whitespace-nowrap px-4 py-3 text-left text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-muted first:pl-5 last:pr-6 sm:px-5 sm:last:pr-7",
        className,
      )}
      {...props}
    >
      {children}
    </th>
  );
}

export function TableBody({ children, className }: { children: ReactNode; className?: string }) {
  return <tbody className={cn("divide-y divide-border bg-white", className)}>{children}</tbody>;
}

export function TableRow({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <tr
      id={id}
      className={cn("transition-colors hover:bg-[#f7f8fb]", className)}
    >
      {children}
    </tr>
  );
}

export function TableCell({
  children,
  className,
  ...props
}: {
  children: ReactNode;
  className?: string;
} & Omit<TdHTMLAttributes<HTMLTableCellElement>, "className" | "children">) {
  return (
    <td
      className={cn(
        "px-4 py-3.5 align-middle text-sm text-foreground first:pl-5 last:pr-6 sm:px-5 sm:last:pr-7",
        className,
      )}
      {...props}
    >
      {children}
    </td>
  );
}
