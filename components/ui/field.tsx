"use client";

import {
  Description,
  FieldError,
  Input,
  Label,
  TextArea,
  TextField,
} from "@heroui/react";
import type { ComponentProps, ChangeEvent } from "react";

import { QuickExamples } from "@/components/ui/quick-examples";
import { cn } from "@/lib/utils";

export type FieldExample = {
  label: string;
  value: string;
};

type FieldProps = Omit<ComponentProps<typeof Input>, "className"> & {
  label: string;
  hint?: string;
  description?: string;
  error?: string;
  className?: string;
  wrapperClassName?: string;
  multiline?: boolean;
  rows?: number;
  isRequired?: boolean;
  examples?: FieldExample[];
  onExampleSelect?: (value: string) => void;
};

export function Field({
  label,
  hint,
  description,
  error,
  className,
  wrapperClassName,
  id,
  multiline,
  rows = 4,
  isRequired,
  required,
  examples,
  onExampleSelect,
  onChange,
  value,
  ...props
}: FieldProps) {
  const inputId = id ?? (typeof props.name === "string" ? props.name : undefined);
  const requiredFlag = Boolean(isRequired ?? required);

  function applyExample(next: string) {
    if (onExampleSelect) {
      onExampleSelect(next);
      return;
    }
    if (onChange) {
      onChange({
        target: { value: next },
        currentTarget: { value: next },
      } as ChangeEvent<HTMLInputElement>);
    }
  }

  return (
    <TextField
      className={cn("w-full", wrapperClassName)}
      isInvalid={Boolean(error)}
      isRequired={requiredFlag}
      name={typeof props.name === "string" ? props.name : undefined}
    >
      <div className="mb-1.5 min-w-0 space-y-0.5">
        <Label className="block text-sm font-semibold leading-5 text-foreground">{label}</Label>
        {hint ? (
          <Description className="block text-xs leading-5 text-muted">{hint}</Description>
        ) : null}
      </div>
      {multiline ? (
        <TextArea
          {...(props as ComponentProps<typeof TextArea>)}
          className={cn("min-h-24", className)}
          fullWidth
          id={inputId}
          rows={rows}
          value={value}
          variant="secondary"
          onChange={onChange as ComponentProps<typeof TextArea>["onChange"]}
        />
      ) : (
        <Input
          {...props}
          className={className}
          fullWidth
          id={inputId}
          value={value}
          variant="secondary"
          onChange={onChange}
        />
      )}
      {description ? <p className="mt-1.5 text-xs leading-5 text-muted">{description}</p> : null}
      {examples?.length ? (
        <QuickExamples
          className="mt-2"
          items={examples.map((item) => ({
            label: item.label,
            onSelect: () => applyExample(item.value),
          }))}
        />
      ) : null}
      {error ? <FieldError className="mt-1.5 text-xs">{error}</FieldError> : null}
    </TextField>
  );
}
