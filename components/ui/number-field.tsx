"use client";

import { Description, Label, NumberField as HeroNumberField } from "@heroui/react";

import { cn } from "@/lib/utils";

export function NumberField({
  label,
  hint,
  description,
  error,
  value,
  onChange,
  min,
  max,
  step,
  isRequired,
  className,
  "aria-label": ariaLabel,
}: {
  label: string;
  hint?: string;
  description?: string;
  error?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  isRequired?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-1.5", className)}>
      <div className="min-w-0 space-y-0.5">
        <Label className="block text-sm font-semibold leading-5 text-foreground">{label}</Label>
        {hint ? (
          <Description className="block text-xs leading-5 text-muted">{hint}</Description>
        ) : null}
      </div>
      <HeroNumberField
        aria-label={ariaLabel || label}
        fullWidth
        isInvalid={Boolean(error)}
        isRequired={isRequired}
        maxValue={max}
        minValue={min}
        step={step}
        value={value ?? Number.NaN}
        variant="secondary"
        onChange={(next) => {
          onChange(Number.isNaN(next) ? null : next);
        }}
      >
        <HeroNumberField.Group>
          <HeroNumberField.DecrementButton />
          <HeroNumberField.Input />
          <HeroNumberField.IncrementButton />
        </HeroNumberField.Group>
      </HeroNumberField>
      {description ? <p className="text-xs leading-5 text-muted">{description}</p> : null}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}
