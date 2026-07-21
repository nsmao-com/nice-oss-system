"use client";

import { Chip } from "@heroui/react";

import { cn } from "@/lib/utils";

export function StatusChip({
  label,
  tone = "default",
  className,
}: {
  label: string;
  tone?: "default" | "success" | "warning" | "danger" | "accent";
  className?: string;
}) {
  const color =
    tone === "success"
      ? "success"
      : tone === "warning"
        ? "warning"
        : tone === "danger"
          ? "danger"
          : tone === "accent"
            ? "accent"
            : "default";

  return (
    <Chip
      className={cn("max-w-none shrink-0 whitespace-nowrap", className)}
      color={color}
      size="sm"
      variant="soft"
    >
      <Chip.Label className="whitespace-nowrap">{label}</Chip.Label>
    </Chip>
  );
}
