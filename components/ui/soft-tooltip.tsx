"use client";

import { Tooltip as HeroTooltip } from "@heroui/react";
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * HeroUI TooltipTriggerPrimitive expects a pressable/focusable child.
 * Do NOT wrap children in Tooltip.Trigger (that renders a non-pressable div and
 * triggers: "PressResponder was rendered without a pressable child").
 */
export function SoftTooltip({
  content,
  children,
  placement = "right",
  delay = 180,
  className,
}: {
  content: ReactNode;
  children: ReactElement;
  placement?: "top" | "bottom" | "left" | "right";
  delay?: number;
  className?: string;
}) {
  const child = Children.only(children);
  if (!isValidElement(child)) {
    throw new Error("SoftTooltip requires a single React element child");
  }

  const trigger = className
    ? cloneElement(child as ReactElement<{ className?: string }>, {
        className: cn((child.props as { className?: string }).className, className),
      })
    : child;

  return (
    <HeroTooltip closeDelay={80} delay={delay}>
      {trigger}
      <HeroTooltip.Content
        className="rounded-xl border border-[#e7ebf1] bg-[#2a3340] px-2.5 py-1.5 text-xs font-medium text-white shadow-[0_10px_30px_rgba(28,36,48,0.18)]"
        placement={placement}
        showArrow
      >
        {content}
      </HeroTooltip.Content>
    </HeroTooltip>
  );
}
