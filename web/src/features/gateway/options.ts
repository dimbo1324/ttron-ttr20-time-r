/** The steps each gateway setting offers, in ms or counts. */
export const INTERVAL_OPTIONS = [1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000] as const;
export const OFFSET_OPTIONS = [0, 500, 1000, 2000, 5000, 10_000] as const;
export const TIMEOUT_OPTIONS = [250, 500, 1000, 1500, 2000, 3000, 5000] as const;
export const RETRY_OPTIONS = [0, 1, 2, 3, 5] as const;
export const RETRY_DELAY_OPTIONS = [0, 100, 200, 500, 1000] as const;
export const WARN_OPTIONS = [500, 1000, 2000, 5000, 10_000] as const;
export const CRITICAL_OPTIONS = [5000, 10_000, 30_000, 60_000, 300_000] as const;
export const POLICY_OPTIONS = [1, 2, 3, 5, 10, 20] as const;

/** How many intervals the schedule timeline shows. */
export const TIMELINE_INTERVALS = 12;

/** Offsets that are legal for `intervalMs`: strictly inside the interval. */
export function offsetsFor(intervalMs: number): number[] {
  return OFFSET_OPTIONS.filter((offset) => offset < intervalMs);
}

/** Timeouts that leave room inside the interval. */
export function timeoutsFor(intervalMs: number): number[] {
  return TIMEOUT_OPTIONS.filter((timeout) => timeout < intervalMs);
}

/** Critical thresholds above the warning one, so the pair stays ordered. */
export function criticalsFor(warnMs: number): number[] {
  return CRITICAL_OPTIONS.filter((value) => value > warnMs);
}

/** Warning thresholds below the critical one. */
export function warningsFor(criticalMs: number): number[] {
  return WARN_OPTIONS.filter((value) => value < criticalMs);
}
