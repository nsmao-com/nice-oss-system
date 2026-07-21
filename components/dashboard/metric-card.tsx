"use client";

import { Card } from "@heroui/react";
import type { ReactNode } from "react";

import { HoverLift, StaggerItem } from "@/components/motion/page-reveal";
import { cn } from "@/lib/utils";

export function MetricCard({
  icon,
  label,
  value,
  detail,
  accent = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  accent?: boolean;
}) {
  return (
    <StaggerItem className="h-full w-full">
      <HoverLift>
        <Card
          className={cn(
            "h-full min-h-36 w-full border border-white/80 bg-white shadow-[0_1px_2px_rgba(28,36,48,0.04),0_10px_28px_rgba(28,36,48,0.05)]",
            accent && "bg-gradient-to-br from-[#fff7f0] to-white",
          )}
          variant="secondary"
        >
          <Card.Content className="flex h-full flex-col p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">
                  {label}
                </p>
                <p className="mt-1 text-sm text-muted">{detail}</p>
              </div>
              <div
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl",
                  accent ? "bg-accent text-accent-foreground shadow-sm" : "bg-[#eef1f6] text-[#2a3340]",
                )}
                title={label}
              >
                {icon}
              </div>
            </div>
            <p className="mt-auto pt-5 text-3xl font-bold tracking-tight text-foreground tabular-nums">
              {value}
            </p>
          </Card.Content>
        </Card>
      </HoverLift>
    </StaggerItem>
  );
}
