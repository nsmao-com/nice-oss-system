"use client";

import { cn } from "@/lib/utils";

export function StatusMessage({
  tone,
  children,
  className,
}: {
  tone: "error" | "success" | "warning";
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-xl border px-3.5 py-3 text-sm",
        tone === "error"
          ? "border-danger/30 bg-danger/10 text-danger"
          : tone === "warning"
            ? "border-amber-500/30 bg-amber-500/10 text-amber-800"
            : "border-success/30 bg-success/10 text-success",
        className,
      )}
    >
      {children}
    </div>
  );
}
