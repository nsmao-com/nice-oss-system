"use client";

import { Checkbox } from "@heroui/react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * HeroUI v3 Checkbox: Control must live inside Content, otherwise
 * Control and label stack vertically (root .checkbox is flex-col).
 */
export function AppCheckbox({
  isSelected,
  onChange,
  isDisabled,
  isIndeterminate,
  label,
  description,
  children,
  className,
  "aria-label": ariaLabel,
}: {
  isSelected: boolean;
  onChange: (checked: boolean) => void;
  isDisabled?: boolean;
  isIndeterminate?: boolean;
  label?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  "aria-label"?: string;
}) {
  const hasText = Boolean(children || label || description);

  return (
    <Checkbox
      aria-label={ariaLabel || (typeof label === "string" ? label : undefined)}
      className={cn(className)}
      isDisabled={isDisabled}
      isIndeterminate={isIndeterminate}
      isSelected={isSelected}
      onChange={onChange}
    >
      <Checkbox.Content className={cn(!hasText && "gap-0")}>
        <Checkbox.Control>
          <Checkbox.Indicator />
        </Checkbox.Control>
        {children ? (
          children
        ) : hasText ? (
          <span className="min-w-0">
            {label ? <span className="block text-sm font-medium text-foreground">{label}</span> : null}
            {description ? <span className="mt-0.5 block text-xs text-muted">{description}</span> : null}
          </span>
        ) : null}
      </Checkbox.Content>
    </Checkbox>
  );
}
