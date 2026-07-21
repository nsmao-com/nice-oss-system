"use client";

import { Button, Dropdown, Label } from "@heroui/react";
import { MoreHorizontal } from "lucide-react";
import type { ReactNode } from "react";

import { useT } from "@/components/i18n/locale-provider";

export type MoreActionItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  isDisabled?: boolean;
  variant?: "default" | "danger";
};

export function MoreActions({
  items,
  onAction,
  size = "sm",
  label,
  isDisabled,
}: {
  items: MoreActionItem[];
  onAction: (id: string) => void;
  size?: "sm" | "md";
  label?: string;
  isDisabled?: boolean;
}) {
  const t = useT();
  const resolvedLabel = label ?? t("action.more");
  if (!items.length) return null;

  return (
    <Dropdown>
      <Button
        aria-label={resolvedLabel}
        isDisabled={isDisabled}
        size={size}
        type="button"
        variant="secondary"
      >
        <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        {resolvedLabel}
      </Button>
      <Dropdown.Popover className="min-w-[11rem]" placement="bottom end">
        <Dropdown.Menu
          aria-label={resolvedLabel}
          disabledKeys={items.filter((item) => item.isDisabled).map((item) => item.id)}
          onAction={(key) => onAction(String(key))}
        >
          {items.map((item) => (
            <Dropdown.Item
              id={item.id}
              key={item.id}
              textValue={item.label}
              variant={item.variant === "danger" ? "danger" : "default"}
            >
              <span className="inline-flex items-center gap-2">
                {item.icon}
                <Label>{item.label}</Label>
              </span>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
