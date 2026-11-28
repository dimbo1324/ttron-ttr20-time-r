import { appendBounded } from "./stats";

export const HEALTH_STATES = ["unknown", "online", "degraded", "offline"] as const;

export type HealthState = (typeof HEALTH_STATES)[number];

export interface HealthPolicy {
  degradeAfter: number;
  offlineAfter: number;
  recoverAfter: number;
}

export interface HealthSnapshot {
  state: HealthState;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  successes: number;
  failures: number;
  /** Rolling window of outcomes, newest last. */
  window: boolean[];
  /** Latencies of the successful outcomes in the window. */
  latencies: number[];
}

/** Matches the Go tracker's default window. */
export const HEALTH_WINDOW_SIZE = 60;

export const EMPTY_HEALTH: HealthSnapshot = {
  state: "unknown",
  consecutiveFailures: 0,
  consecutiveSuccesses: 0,
  successes: 0,
  failures: 0,
  window: [],
  latencies: [],
};

export function toHealthState(value: string): HealthState {
  return (HEALTH_STATES as readonly string[]).includes(value) ? (value as HealthState) : "unknown";
}

function nextState(
  current: HealthState,
  success: boolean,
  consecutiveFailures: number,
  consecutiveSuccesses: number,
  policy: HealthPolicy,
): HealthState {
  if (success) {
    if (current === "online" || current === "unknown") return "online";
    return consecutiveSuccesses >= policy.recoverAfter ? "online" : current;
  }
  if (consecutiveFailures >= policy.offlineAfter) return "offline";
  if (consecutiveFailures >= policy.degradeAfter) return "degraded";
  return current;
}

/**
 * State machine with hysteresis in both directions: one bad poll is not an
 * outage, and one good poll after an outage is not a recovery.
 */
export function recordOutcome(
  snapshot: HealthSnapshot,
  success: boolean,
  policy: HealthPolicy,
  latencyMs = 0,
): HealthSnapshot {
  const consecutiveFailures = success ? 0 : snapshot.consecutiveFailures + 1;
  const consecutiveSuccesses = success ? snapshot.consecutiveSuccesses + 1 : 0;

  return {
    state: nextState(snapshot.state, success, consecutiveFailures, consecutiveSuccesses, policy),
    consecutiveFailures,
    consecutiveSuccesses,
    successes: snapshot.successes + (success ? 1 : 0),
    failures: snapshot.failures + (success ? 0 : 1),
    window: appendBounded(snapshot.window, [success], HEALTH_WINDOW_SIZE),
    latencies: success
      ? appendBounded(snapshot.latencies, [latencyMs], HEALTH_WINDOW_SIZE)
      : snapshot.latencies,
  };
}

export function availability(window: readonly boolean[]): number {
  if (window.length === 0) return 0;
  return window.filter(Boolean).length / window.length;
}
