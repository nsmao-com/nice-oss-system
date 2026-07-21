"use client";

import { Switch } from "@heroui/react";

/** HeroUI v3: press handling lives on Switch.Content (SwitchButton). Control alone does not toggle. */
export function AppSwitch({
  isSelected,
  onChange,
  isDisabled,
  label,
  description,
  "aria-label": ariaLabel,
}: {
  isSelected: boolean;
  onChange: (checked: boolean) => void;
  isDisabled?: boolean;
  label?: string;
  description?: string;
  "aria-label"?: string;
}) {
  return (
    <Switch
      aria-label={ariaLabel || label}
      isDisabled={isDisabled}
      isSelected={isSelected}
      onChange={onChange}
    >
      <Switch.Content>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
        {label || description ? (
          <span className="min-w-0">
            {label ? <span className="block text-sm font-semibold text-foreground">{label}</span> : null}
            {description ? <span className="mt-0.5 block text-xs text-muted">{description}</span> : null}
          </span>
        ) : null}
      </Switch.Content>
    </Switch>
  );
}
