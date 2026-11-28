import type { ChecksumMode, IdentityFields } from "@/domain/ft12";
import {
  type ClockThresholds,
  EMPTY_HEALTH,
  type HealthPolicy,
  type HealthSnapshot,
  type ScheduleMode,
  type SkewSample,
} from "@/domain/monitoring";
import type { LogEvent } from "../events";

/** Faults the simulated device can inject. */
export interface DeviceFaults {
  responseDelayMs: number;
  /** Probability in [0, 1] that an answer carries a broken checksum. */
  badChecksumProb: number;
  /** Probability in [0, 1] that an answer arrives in two pieces. */
  fragmentProb: number;
  fragmentDelayMs: number;
  noResponse: boolean;
  closeAfterRequest: boolean;
  clockOffsetMs: number;
  clockDriftPerDayMs: number;
}

export interface GatewaySettings {
  scheduleMode: ScheduleMode;
  intervalMs: number;
  offsetMs: number;
  requestTimeoutMs: number;
  retryAttempts: number;
  /** Delay before the first retry; doubles on each further attempt. */
  retryDelayMs: number;
  thresholds: ClockThresholds;
  policy: HealthPolicy;
  identityProbe: boolean;
}

export interface BenchCounters {
  successfulReads: number;
  failedReads: number;
  reconnects: number;
  retries: number;
  protocolErrors: number;
  exhaustedPolls: number;
  connections: number;
}

/** What the operator configures. */
export interface BenchConfig {
  checksumMode: ChecksumMode;
  adapterAddress: number;
  faults: DeviceFaults;
  identity: IdentityFields;
  gateway: GatewaySettings;
}

/** What the simulation accumulates. */
export interface BenchRuntime {
  running: boolean;
  connected: boolean;
  events: LogEvent[];
  samples: SkewSample[];
  health: HealthSnapshot;
  counters: BenchCounters;
  cycle: number;
  nextPollAt: number;
  lastCycleAt: number;
  lastDeviceTime: number | null;
  identityRead: IdentityFields | null;
  /** Instant the drift is measured from; reset when the drift rate changes. */
  clockOrigin: number;
  /** Next log row id; part of the state so two benches never share a counter. */
  nextEventId: number;
}

export const MAX_EVENTS = 400;
export const MAX_SAMPLES = 120;

export const DEFAULT_FAULTS: DeviceFaults = {
  responseDelayMs: 0,
  badChecksumProb: 0,
  fragmentProb: 0,
  fragmentDelayMs: 40,
  noResponse: false,
  closeAfterRequest: false,
  clockOffsetMs: 0,
  clockDriftPerDayMs: 0,
};

export const DEFAULT_GATEWAY: GatewaySettings = {
  scheduleMode: "aligned",
  intervalMs: 5000,
  offsetMs: 0,
  requestTimeoutMs: 1500,
  retryAttempts: 2,
  retryDelayMs: 200,
  thresholds: { warnMs: 2000, criticalMs: 30_000 },
  policy: { degradeAfter: 3, offlineAfter: 10, recoverAfter: 2 },
  identityProbe: true,
};

export const DEFAULT_IDENTITY: IdentityFields = {
  model: "TTR20",
  serial: "SN-0000042",
  firmware: "1.2.3",
};

export const DEFAULT_ADAPTER_ADDRESS = 1;

export const EMPTY_COUNTERS: BenchCounters = {
  successfulReads: 0,
  failedReads: 0,
  reconnects: 0,
  retries: 0,
  protocolErrors: 0,
  exhaustedPolls: 0,
  connections: 0,
};

export function defaultConfig(): BenchConfig {
  return {
    checksumMode: "sum",
    adapterAddress: DEFAULT_ADAPTER_ADDRESS,
    faults: { ...DEFAULT_FAULTS },
    identity: { ...DEFAULT_IDENTITY },
    gateway: { ...DEFAULT_GATEWAY },
  };
}

export function initialRuntime(now: number): BenchRuntime {
  return {
    running: false,
    connected: false,
    events: [],
    samples: [],
    health: EMPTY_HEALTH,
    counters: { ...EMPTY_COUNTERS },
    cycle: 0,
    nextPollAt: 0,
    lastCycleAt: 0,
    lastDeviceTime: null,
    identityRead: null,
    clockOrigin: now,
    nextEventId: 1,
  };
}
