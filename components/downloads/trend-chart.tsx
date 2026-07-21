"use client";

import { useMemo, useState } from "react";

import { useI18n } from "@/components/i18n/locale-provider";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

export type TrendDay = {
  key: string;
  label: string;
  total: number;
  denied: number;
  shared: number;
  bytes: string;
};

export function DownloadsTrendChart({ days }: { days: TrendDay[] }) {
  const { t } = useI18n();
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const maxTrend = useMemo(
    () => Math.max(...days.map((item) => item.total), 1),
    [days],
  );
  const active = days.find((item) => item.key === activeKey) ?? null;
  const activeIndex = active ? days.findIndex((item) => item.key === active.key) : -1;

  return (
    <div className="px-5 pb-6 pt-2 sm:px-6">
      <div
        className="relative h-52"
        onMouseLeave={() => setActiveKey(null)}
      >
        {/* Horizontal grid lines */}
        <div className="pointer-events-none absolute inset-x-0 bottom-7 top-8 flex flex-col justify-between">
          {[0, 1, 2, 3].map((line) => (
            <div key={line} className="border-t border-dashed border-[#e7ebf1]" />
          ))}
        </div>

        {/* Floating tooltip */}
        {active ? (
          <div
            className="pointer-events-none absolute top-0 z-20 -translate-x-1/2 rounded-2xl border border-border bg-white px-3 py-2 shadow-[0_10px_30px_rgba(28,36,48,0.12)]"
            style={{
              left: `${((activeIndex + 0.5) / Math.max(days.length, 1)) * 100}%`,
            }}
          >
            <p className="text-[0.68rem] font-semibold uppercase tracking-wider text-muted">
              {active.key}
            </p>
            <div className="mt-1 space-y-0.5 text-xs text-foreground">
              <p>
                {t("chart.downloads.requests")}{" "}
                <span className="font-semibold tabular-nums">{active.total}</span>
              </p>
              <p>
                {t("chart.downloads.shared")}{" "}
                <span className="font-semibold tabular-nums">{active.shared}</span>
                <span className="mx-1 text-muted">·</span>
                {t("chart.downloads.denied")}{" "}
                <span className="font-semibold tabular-nums text-danger">{active.denied}</span>
              </p>
              <p className="text-muted">
                {t("chart.downloads.transferred")}{" "}
                <span className="font-mono tabular-nums text-foreground">{formatBytes(active.bytes)}</span>
              </p>
            </div>
          </div>
        ) : null}

        <div className="absolute inset-x-0 bottom-0 top-8 flex items-end gap-1.5 sm:gap-2">
          {days.map((day) => {
            const ratio = day.total / maxTrend;
            const height = day.total <= 0 ? 6 : Math.max(14, Math.round(ratio * 100));
            const deniedHeight =
              day.total > 0 ? Math.max(0, Math.round((day.denied / day.total) * height)) : 0;
            const isActive = activeKey === day.key;

            return (
              <button
                key={day.key}
                type="button"
                className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 outline-none"
                onFocus={() => setActiveKey(day.key)}
                onMouseEnter={() => setActiveKey(day.key)}
                aria-label={t("chart.downloads.barAria", { date: day.key, count: day.total })}
              >
                {/* Hover guide line */}
                <span
                  className={cn(
                    "pointer-events-none absolute inset-x-1/2 top-0 bottom-6 w-px -translate-x-1/2 transition",
                    isActive ? "bg-accent/70 opacity-100" : "bg-transparent opacity-0",
                  )}
                />
                {/* Soft hover band */}
                <span
                  className={cn(
                    "pointer-events-none absolute inset-x-0 top-0 bottom-6 rounded-xl transition",
                    isActive ? "bg-accent/[0.06]" : "bg-transparent",
                  )}
                />

                <span
                  className={cn(
                    "relative z-10 text-[0.62rem] font-semibold tabular-nums transition",
                    isActive
                      ? "text-foreground opacity-100"
                      : day.total > 0
                        ? "text-muted opacity-0 group-hover:opacity-100"
                        : "text-muted/80 opacity-100",
                  )}
                >
                  {day.total}
                </span>

                <div
                  className={cn(
                    "relative z-10 w-full overflow-hidden rounded-t-lg transition duration-200",
                    isActive
                      ? "bg-[#2a3340] shadow-[0_0_0_1px_rgba(42,51,64,0.12)]"
                      : day.total > 0
                        ? "bg-[#c5ccd8] group-hover:bg-[#aeb6c4]"
                        : "bg-[#e7ebf1] group-hover:bg-[#dce1e9]",
                  )}
                  style={{ height: `${height}%` }}
                >
                  {deniedHeight > 0 ? (
                    <div
                      className={cn(
                        "absolute inset-x-0 bottom-0 transition",
                        isActive ? "bg-danger" : "bg-danger/70",
                      )}
                      style={{ height: `${deniedHeight}%` }}
                    />
                  ) : null}
                </div>

                <span
                  className={cn(
                    "relative z-10 text-[0.62rem] font-medium transition",
                    isActive ? "text-foreground" : "text-muted",
                  )}
                >
                  {day.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#c5ccd8]" /> {t("chart.downloads.legendHasRequests")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#e7ebf1]" /> {t("chart.downloads.legendZero")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-danger/70" /> {t("chart.downloads.legendDenied")}
        </span>
        <span className="text-muted">{t("chart.downloads.hoverHint")}</span>
      </div>
    </div>
  );
}
