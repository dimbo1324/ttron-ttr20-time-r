import type { ClockThresholds, SkewSample } from "@/domain/monitoring";
import { cn } from "@/shared/lib/cn";
import {
  extentOf,
  gaugeFraction,
  linePath,
  scaleLinear,
  seriesPoints,
  tickFractions,
} from "./chartMath";

const SPARK_W = 120;
const SPARK_H = 28;
const SPARK_PAD = 2;

export function Sparkline({ values, label }: { values: readonly number[]; label: string }) {
  const path = linePath(seriesPoints(values, SPARK_W, SPARK_H, SPARK_PAD));
  return (
    <svg
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      className="h-7 w-full"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <path
        d={path}
        fill="none"
        stroke="var(--c-accent)"
        strokeWidth="1.4"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const CHART_W = 560;
const CHART_H = 160;
const CHART_PAD = 10;

/**
 * Skew over the sample window, with the warning band drawn behind it so the
 * reader sees how close the line runs to a threshold.
 */
export function SkewChart({
  samples,
  thresholds,
  label,
  emptyText,
}: {
  samples: readonly SkewSample[];
  thresholds: ClockThresholds;
  label: string;
  emptyText: string;
}) {
  if (samples.length === 0) {
    return (
      <div
        role="img"
        aria-label={label}
        className="flex h-40 items-center justify-center rounded-md border border-dashed border-line-strong text-[12px] text-ink-mute"
      >
        {emptyText}
      </div>
    );
  }
  const values = samples.map((sample) => sample.skewMs);
  const extent = extentOf(values, [0]);
  const toY = scaleLinear(extent, CHART_H - CHART_PAD, CHART_PAD);
  const path = linePath(seriesPoints(values, CHART_W, CHART_H, CHART_PAD, extent));
  const band = (limit: number) => {
    const top = toY(Math.min(extent.max, limit));
    const bottom = toY(Math.max(extent.min, -limit));
    return { y: Math.min(top, bottom), height: Math.abs(bottom - top) };
  };
  const warn = band(thresholds.warnMs);
  const zero = toY(0);

  return (
    <svg
      viewBox={`0 0 ${CHART_W} ${CHART_H}`}
      className="h-40 w-full"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      {thresholds.warnMs > 0 && (
        <rect x={0} width={CHART_W} y={warn.y} height={warn.height} fill="var(--c-accent-soft)" />
      )}
      <line
        x1={0}
        x2={CHART_W}
        y1={zero}
        y2={zero}
        stroke="var(--c-line-strong)"
        strokeDasharray="3 4"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={path}
        fill="none"
        stroke="var(--c-accent)"
        strokeWidth="1.6"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** The last outcomes as a strip of cells: filled for success, hollow for failure. */
export function OutcomeStrip({ window, label }: { window: readonly boolean[]; label: string }) {
  return (
    <div role="img" aria-label={label} className="flex h-5 items-stretch gap-[2px]">
      {window.map((ok, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: positions in a fixed window have no other identity
          key={index}
          className={cn(
            "min-w-[3px] flex-1 rounded-[1px]",
            ok ? "bg-ink-soft" : "border border-bad bg-transparent",
          )}
        />
      ))}
    </div>
  );
}

/**
 * Skew on a symmetric gauge spanning ±critical, with the warning marks inside.
 * The needle is the median, the thing the clock state is judged on.
 */
export function SkewGauge({
  valueMs,
  thresholds,
  label,
}: {
  valueMs: number;
  thresholds: ClockThresholds;
  label: string;
}) {
  const limit = thresholds.criticalMs;
  const needle = gaugeFraction(valueMs, limit) * 100;
  const warn = limit > 0 ? (thresholds.warnMs / limit) * 50 : 0;
  return (
    <div role="img" aria-label={label} className="relative h-2 w-full rounded-full bg-sunken">
      <span
        className="absolute inset-y-0 rounded-full bg-accent-soft"
        style={{ left: `${50 - warn}%`, right: `${50 - warn}%` }}
      />
      <span className="absolute inset-y-[-3px] left-1/2 w-px bg-line-strong" />
      <span
        className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent transition-[left] duration-500"
        style={{ left: `${needle}%` }}
      />
    </div>
  );
}

const FUTURE_SHARE = 0.1;

/** Poll ticks over a window ending just after now; aligned schedules show an even comb. */
export function ScheduleTimeline({
  ticks,
  now,
  spanMs,
  nextPollAt,
  label,
}: {
  ticks: readonly number[];
  now: number;
  spanMs: number;
  nextPollAt: number;
  label: string;
}) {
  // Most of the window is the past; the last tenth leaves room for the next poll.
  const end = now + spanMs * FUTURE_SHARE;
  const start = end - spanMs;
  const fractions = tickFractions(ticks, start, now);
  const next = nextPollAt > now ? (tickFractions([nextPollAt], start, end)[0] ?? null) : null;
  return (
    <div
      role="img"
      aria-label={label}
      className="relative h-10 w-full rounded-md border border-line bg-sunken"
    >
      {fractions.map((fraction, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: ticks may coincide; position is the identity
          key={index}
          className="absolute top-2 bottom-2 w-px bg-accent"
          style={{ left: `${fraction * 100}%` }}
        />
      ))}
      {next !== null && (
        <span
          className="absolute top-1 bottom-1 w-px border-l border-dashed border-ink-mute"
          style={{ left: `${next * 100}%` }}
        />
      )}
    </div>
  );
}
