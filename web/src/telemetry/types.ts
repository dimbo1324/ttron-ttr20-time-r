import type { LogEvent } from "@/domain/events";
import type { ChecksumMode, IdentityFields } from "@/domain/ft12";
import type {
  ClockReport,
  ClockState,
  ClockThresholds,
  HealthPolicy,
  HealthState,
  ScheduleMode,
  SkewSample,
} from "@/domain/monitoring";

/**
 * The vocabulary every card is written against. The bench and the real Go
 * gateway measure the same things in different shapes; both are normalised
 * into `Telemetry` so no card needs to know which one it is drawing.
 */

export type TelemetrySource = "bench" | "live";

export const TELEMETRY_SOURCES: readonly TelemetrySource[] = ["bench", "live"];

/** `ready` always for the bench; the live source can also be connecting or unreachable. */
export type LinkState = "ready" | "connecting" | "unreachable";

export interface HealthView {
  state: HealthState;
  availability: number;
  /** Raw outcomes, oldest first. */
  window: boolean[];
  windowSamples: number;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
}

export interface CounterView {
  successfulReads: number;
  failedReads: number;
  retries: number;
  protocolErrors: number;
  reconnects: number;
  connections: number;
}

export interface ScheduleView {
  mode: ScheduleMode;
  intervalMs: number;
  offsetMs: number;
  /** Epoch ms; 0 when nothing is scheduled. */
  nextPollAt: number;
}

export interface LimitsView {
  requestTimeoutMs: number;
  connectTimeoutMs: number;
  retryAttempts: number;
  retryDelayMs: number;
}

/** One knob at a time; the routing layer fills in the rest. */
export interface SettingsPatch {
  scheduleMode?: ScheduleMode;
  intervalMs?: number;
  offsetMs?: number;
  requestTimeoutMs?: number;
  retryAttempts?: number;
  retryDelayMs?: number;
  warnMs?: number;
  criticalMs?: number;
  degradeAfter?: number;
  offlineAfter?: number;
  recoverAfter?: number;
}

export interface FleetDevice {
  id: string;
  name: string;
  target: string;
  running: boolean;
  health: HealthState;
  clock: ClockState;
  skewMs: number;
  availability: number;
  samples: number;
}

export interface FleetView {
  devices: FleetDevice[];
  online: number;
  degraded: number;
  offline: number;
  clockWarn: number;
  clockCritical: number;
  worstSkewMs: number;
  worstDeviceId: string;
}

/**
 * Faults in effect. The clock fields are null on the live source: the Go
 * emulator has no such setting, and zero would claim the clock was checked.
 */
export interface FaultView {
  responseDelayMs: number;
  badChecksumProb: number;
  fragmentProb: number;
  fragmentDelayMs: number;
  noResponse: boolean;
  closeAfterRequest: boolean;
  clockOffsetMs: number | null;
  clockDriftPerDayMs: number | null;
}

export interface Telemetry {
  source: TelemetrySource;
  link: LinkState;
  /** What went wrong on the link, in the source's own words. */
  error: string | null;
  /** Whether the settings may be written right now. */
  editable: boolean;
  /** Device the settings belong to, when the source names one. */
  deviceName: string | null;
  running: boolean;
  connected: boolean;
  checksumMode: ChecksumMode;
  target: string | null;
  events: LogEvent[];
  ticks: number[];
  clock: ClockReport;
  thresholds: ClockThresholds;
  samples: SkewSample[];
  health: HealthView;
  policy: HealthPolicy;
  counters: CounterView;
  schedule: ScheduleView;
  limits: LimitsView;
  identity: IdentityFields | null;
  lastDeviceTime: number | null;
  lastCycleAt: number;
  fleet: FleetView | null;
  faults: FaultView | null;
  /** Why the last settings write was refused; outlives the next refresh. */
  settingsError: string | null;
}

export function countActiveFaults(faults: FaultView | null): number {
  if (!faults) return 0;
  return [
    faults.responseDelayMs > 0,
    faults.badChecksumProb > 0,
    faults.fragmentProb > 0,
    faults.noResponse,
    faults.closeAfterRequest,
    (faults.clockOffsetMs ?? 0) !== 0,
    (faults.clockDriftPerDayMs ?? 0) !== 0,
  ].filter(Boolean).length;
}
