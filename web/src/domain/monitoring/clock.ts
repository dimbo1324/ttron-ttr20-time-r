import { linearFit, median } from "./stats";
import { MS_PER_DAY, MS_PER_MINUTE, MS_PER_SECOND } from "./time";

export const CLOCK_STATES = ["unknown", "ok", "warn", "critical"] as const;

export type ClockState = (typeof CLOCK_STATES)[number];

export interface ClockThresholds {
  warnMs: number;
  criticalMs: number;
}

export interface SkewSample {
  /** Reference instant: request time plus half the round trip. */
  at: number;
  skewMs: number;
  roundTripMs: number;
}

export interface ClockReport {
  state: ClockState;
  skewMs: number;
  medianMs: number;
  minMs: number;
  maxMs: number;
  driftPerDayMs: number;
  driftDetermined: boolean;
  fit: number;
  samples: number;
  roundTripMs: number;
}

/** Fewer samples than this and neither the drift nor the median means much. */
export const MIN_DRIFT_SAMPLES = 3;

/**
 * Shortest window a drift is estimated over, matching `clock.MinDriftSpan` in
 * Go: the wire carries whole seconds, so over a few seconds the quantisation
 * alone would read as a drift of hours per day.
 */
export const MIN_DRIFT_SPAN_MS = MS_PER_MINUTE;

export const EMPTY_CLOCK_REPORT: ClockReport = {
  state: "unknown",
  skewMs: 0,
  medianMs: 0,
  minMs: 0,
  maxMs: 0,
  driftPerDayMs: 0,
  driftDetermined: false,
  fit: 0,
  samples: 0,
  roundTripMs: 0,
};

export function toClockState(value: string): ClockState {
  return (CLOCK_STATES as readonly string[]).includes(value) ? (value as ClockState) : "unknown";
}

export function classifySkew(skewMs: number, thresholds: ClockThresholds): ClockState {
  const magnitude = Math.abs(skewMs);
  if (magnitude >= thresholds.criticalMs) return "critical";
  if (magnitude >= thresholds.warnMs) return "warn";
  return "ok";
}

/**
 * Skew of one exchange. The device read its clock somewhere inside the round
 * trip; the midpoint removes line latency that would otherwise look like a
 * slow clock.
 */
export function sampleSkew(
  requestedAt: number,
  receivedAt: number,
  deviceTime: number,
): SkewSample {
  const roundTripMs = Math.max(0, receivedAt - requestedAt);
  const reference = requestedAt + roundTripMs / 2;
  return { at: reference, skewMs: deviceTime - reference, roundTripMs };
}

export interface DriftEstimate {
  perDayMs: number;
  determined: boolean;
  fit: number;
}

/** Drift in ms/day by least squares, with R² so the UI can say how well it fits. */
export function computeDrift(samples: readonly SkewSample[]): DriftEstimate {
  const undetermined: DriftEstimate = { perDayMs: 0, determined: false, fit: 0 };
  const first = samples[0];
  const last = samples.at(-1);
  if (samples.length < MIN_DRIFT_SAMPLES || !first || !last) return undetermined;
  if (last.at - first.at < MIN_DRIFT_SPAN_MS) return undetermined;

  const xs = samples.map((sample) => (sample.at - first.at) / MS_PER_SECOND);
  const ys = samples.map((sample) => sample.skewMs / MS_PER_SECOND);
  const fit = linearFit(xs, ys);
  if (!fit) return undetermined;

  const secondsPerDay = MS_PER_DAY / MS_PER_SECOND;
  return { perDayMs: fit.slope * secondsPerDay * MS_PER_SECOND, determined: true, fit: fit.r2 };
}

/**
 * Folds a sample window into a report. The state is judged on the median once
 * there are enough samples, so one late answer does not raise an alarm.
 */
export function buildClockReport(
  samples: readonly SkewSample[],
  thresholds: ClockThresholds,
): ClockReport {
  const last = samples.at(-1);
  if (!last) return EMPTY_CLOCK_REPORT;

  const skews = samples.map((sample) => sample.skewMs);
  const medianMs = median(skews);
  const drift = computeDrift(samples);
  const judged = samples.length >= MIN_DRIFT_SAMPLES ? medianMs : last.skewMs;

  return {
    state: classifySkew(judged, thresholds),
    skewMs: last.skewMs,
    medianMs,
    minMs: Math.min(...skews),
    maxMs: Math.max(...skews),
    driftPerDayMs: drift.perDayMs,
    driftDetermined: drift.determined,
    fit: drift.fit,
    samples: samples.length,
    roundTripMs: last.roundTripMs,
  };
}
