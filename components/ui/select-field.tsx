"use client";

import { Description, Label, ListBox, Select } from "@heroui/react";

import { cn } from "@/lib/utils";

export type SelectOption = {
  id: string;
  label: string;
};

export function SelectField({
  label,
  hint,
  error,
  selectedKey,
  onSelectionChange,
  options,
  "aria-label": ariaLabel,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  selectedKey: string;
  onSelectionChange: (key: string) => void;
  options: SelectOption[];
  "aria-label"?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-1.5", className)}>
      <div className="min-w-0 space-y-0.5">
        <Label className="block text-sm font-semibold leading-5 text-foreground">{label}</Label>
        {hint ? (
          <Description className="block text-xs leading-5 text-muted">{hint}</Description>
        ) : null}
      </div>
      <Select
        aria-label={ariaLabel || label}
        fullWidth
        isInvalid={Boolean(error)}
        selectedKey={selectedKey}
        variant="secondary"
        onSelectionChange={(key) => onSelectionChange(String(key))}
      >
        <Select.Trigger className="min-w-0">
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            {options.map((option) => (
              <ListBox.Item id={option.id} key={option.id} textValue={option.label}>
                {option.label}
              </ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
