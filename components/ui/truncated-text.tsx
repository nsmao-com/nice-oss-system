"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { SoftTooltip } from "@/components/ui/soft-tooltip";
import { cn } from "@/lib/utils";

/**
 * Single-line ellipsis text. Shows SoftTooltip with the full value only when truncated.
 */
export function TruncatedText({
  text,
  className,
  tooltipPlacement = "top",
}: {
  text: string;
  className?: string;
  tooltipPlacement?: "top" | "bottom" | "left" | "right";
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [overflowed, setOverflowed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const measure = () => {
      setOverflowed(el.scrollWidth > el.clientWidth + 1);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  const trigger = (
    <button
      aria-label={text}
      className={cn(
        "block max-w-full truncate text-left outline-none transition hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent/30",
        className,
      )}
      ref={ref}
      title={overflowed ? undefined : text}
      type="button"
    >
      {text}
    </button>
  );

  if (!overflowed) return trigger;

  return (
    <SoftTooltip content={<span className="max-w-xs break-all">{text}</span>} placement={tooltipPlacement}>
      {trigger}
    </SoftTooltip>
  );
}

/** Icon + title + optional long subtitle for modal headers (keeps close button from being squeezed). */
export function ModalHeaderBlock({
  icon,
  title,
  subtitle,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: string | null;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 items-start gap-3 pr-10", className)}>
      {icon ? <span className="mt-0.5 shrink-0">{icon}</span> : null}
      <div className="min-w-0 flex-1">
        <div className="min-w-0">{title}</div>
        {subtitle ? (
          <TruncatedText className="mt-1 w-full text-sm text-muted" text={subtitle} />
        ) : null}
      </div>
    </div>
  );
}
