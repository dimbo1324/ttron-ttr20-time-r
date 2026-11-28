export const SCHEDULE_MODES = ["interval", "aligned"] as const;

export type ScheduleMode = (typeof SCHEDULE_MODES)[number];

export function toScheduleMode(value: string): ScheduleMode {
  return value === "aligned" ? "aligned" : "interval";
}

/**
 * Next poll instant.
 *
 * `interval` counts from `now`. `aligned` snaps to boundaries measured from the
 * epoch, so interval 60 s with offset 5 s lands on :05 of every minute across
 * restarts and reconnects.
 */
export function nextPollAt(
  now: number,
  mode: ScheduleMode,
  intervalMs: number,
  offsetMs: number,
): number {
  if (intervalMs <= 0) return now;
  if (mode === "interval") return now + intervalMs;

  const shifted = now - offsetMs;
  const remainder = ((shifted % intervalMs) + intervalMs) % intervalMs;
  const next = shifted - remainder + intervalMs + offsetMs;
  return next <= now ? next + intervalMs : next;
}

/** First poll after connecting: interval polls at once, aligned waits for the boundary. */
export function firstPollAt(
  now: number,
  mode: ScheduleMode,
  intervalMs: number,
  offsetMs: number,
): number {
  return mode === "interval" ? now : nextPollAt(now, mode, intervalMs, offsetMs);
}
