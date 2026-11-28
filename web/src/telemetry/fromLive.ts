import type { ApiEvent, ApiFaultMode, ApiFleet, ApiGatewayStatus, ApiHistory } from "@/api/schema";
import {
  type EventDirection,
  type EventErrorCode,
  type LogEvent,
  pollTicks,
} from "@/domain/events";
import { type ChecksumMode, type IdentityFields, isChecksumMode, parseHex } from "@/domain/ft12";
import {
  type ClockReport,
  EMPTY_CLOCK_REPORT,
  instantToMs,
  type SkewSample,
  toClockState,
  toHealthState,
  toScheduleMode,
} from "@/domain/monitoring";
import type {
  CounterView,
  FaultView,
  FleetView,
  HealthView,
  LinkState,
  ScheduleView,
  Telemetry,
} from "./types";

/** The Go gateway's answers in the console's vocabulary. Everything here is pure. */

const DIRECTIONS: Record<string, EventDirection> = {
  TX: "tx",
  RX: "rx",
  ERR: "err",
  ERROR: "err",
  SYSTEM: "sys",
};

/**
 * Faults recognised by the wording the Go errors are built from. Anything not
 * listed keeps the gateway's own message rather than a misleading label.
 */
const ERROR_PATTERNS: readonly (readonly [RegExp, EventErrorCode])[] = [
  [/invalid checksum/i, "invalidChecksum"],
  [/no response frame/i, "noResponse"],
  [/deadline exceeded|timeout|timed out/i, "timeout"],
  [/EOF|connection reset|connection aborted|use of closed/i, "connectionClosed"],
];

const RUNNING_STATES = new Set(["running", "degraded"]);

export function classifyError(message: string): EventErrorCode | undefined {
  return ERROR_PATTERNS.find(([pattern]) => pattern.test(message))?.[1];
}

export function toChecksumMode(value: string): ChecksumMode {
  return isChecksumMode(value) ? value : "sum";
}

export function isRunningState(state: string): boolean {
  return RUNNING_STATES.has(state);
}

/** RX rows are the device speaking, even though the gateway wrote them down. */
export function toLogEvent(event: ApiEvent): LogEvent {
  const direction = DIRECTIONS[event.direction.toUpperCase()] ?? "sys";
  const message = event.error || event.message;
  return {
    id: event.id,
    at: instantToMs(event.timestamp),
    direction,
    source: direction === "rx" ? "device" : "gateway",
    command: event.command,
    bytes: event.rawHex ? parseHex(event.rawHex).bytes : [],
    errorCode: direction === "err" ? classifyError(message) : undefined,
    detail: message || undefined,
    // The gateway history records neither cycle nor attempt; never inferred.
    cycle: 0,
    attempt: 0,
  };
}

/** Oldest first, the order every view reads in. */
export function toLogEvents(events: readonly ApiEvent[]): LogEvent[] {
  return events.map(toLogEvent).sort((left, right) => left.at - right.at || left.id - right.id);
}

export function toClockReport(status: ApiGatewayStatus): ClockReport {
  const { clock } = status;
  return {
    state: toClockState(clock.state),
    skewMs: clock.skewMs,
    medianMs: clock.medianSkewMs,
    minMs: clock.minSkewMs,
    maxMs: clock.maxSkewMs,
    driftPerDayMs: clock.driftPerDayMs,
    driftDetermined: clock.driftDetermined,
    fit: clock.driftFit,
    samples: clock.samples,
    roundTripMs: clock.roundTripMs,
  };
}

export function toSkewSamples(history: ApiHistory): SkewSample[] {
  return history.clockSamples.map((sample) => ({
    at: instantToMs(sample.at),
    skewMs: sample.skewMs,
    roundTripMs: sample.roundTripMs,
  }));
}

export function toHealthView(status: ApiGatewayStatus, history: ApiHistory): HealthView {
  const { health } = status;
  return {
    state: toHealthState(health.state),
    availability: health.availability,
    window: history.healthOutcomes.map((outcome) => outcome.success),
    windowSamples: health.windowSamples,
    consecutiveFailures: health.consecutiveFailures,
    consecutiveSuccesses: health.consecutiveSuccesses,
    latencyP50Ms: health.latencyP50Ms,
    latencyP95Ms: health.latencyP95Ms,
  };
}

/** `connections` is the gateway's connection attempts: it keeps no session count. */
export function toCounters(status: ApiGatewayStatus): CounterView {
  return {
    successfulReads: status.successfulReads,
    failedReads: status.failedReads,
    retries: status.retry.totalRetries,
    protocolErrors: status.protocolErrors,
    reconnects: status.reconnects,
    connections: status.connectionAttempts,
  };
}

export function toSchedule(status: ApiGatewayStatus): ScheduleView {
  return {
    mode: toScheduleMode(status.schedule.mode),
    intervalMs: status.schedule.intervalMs || status.pollingIntervalMs,
    offsetMs: status.schedule.offsetMs,
    nextPollAt: instantToMs(status.schedule.nextPollAt),
  };
}

export function toIdentity(status: ApiGatewayStatus): IdentityFields | null {
  const { identity } = status;
  if (!identity.known) return null;
  return { model: identity.model, serial: identity.serial, firmware: identity.firmware };
}

export function toFleet(fleet: ApiFleet): FleetView {
  const { summary } = fleet;
  return {
    devices: fleet.devices.map((device) => ({
      id: device.deviceId,
      name: device.deviceName || device.deviceId,
      target: device.targetAddr,
      running: isRunningState(device.state),
      health: toHealthState(device.health.state),
      clock: toClockState(device.clock.state),
      skewMs: device.clock.skewMs,
      availability: device.health.availability,
      samples: device.clock.samples,
    })),
    online: summary.online,
    degraded: summary.degraded,
    offline: summary.offline,
    clockWarn: summary.clockWarn,
    clockCritical: summary.clockCritical,
    worstSkewMs: summary.worstClockSkewMs,
    worstDeviceId: summary.worstClockDeviceId,
  };
}

/**
 * The emulator carries a flag and a probability and raises the flag whenever
 * the probability is positive; only a flag with no probability means "every
 * frame".
 */
function effectiveProbability(flag: boolean, probability: number): number {
  return flag && probability === 0 ? 1 : probability;
}

export function toFaultView(faults: ApiFaultMode | null): FaultView | null {
  if (!faults) return null;
  return {
    responseDelayMs: faults.responseDelayMs,
    badChecksumProb: effectiveProbability(
      faults.corruptChecksum,
      faults.corruptChecksumProbability,
    ),
    fragmentProb: effectiveProbability(faults.fragmentResponse, faults.fragmentProbability),
    fragmentDelayMs: faults.fragmentDelayMs,
    noResponse: faults.noResponse,
    closeAfterRequest: faults.closeAfterRequest,
    clockOffsetMs: null,
    clockDriftPerDayMs: null,
  };
}

const EMPTY_HEALTH_VIEW: HealthView = {
  state: "unknown",
  availability: 0,
  window: [],
  windowSamples: 0,
  consecutiveFailures: 0,
  consecutiveSuccesses: 0,
  latencyP50Ms: 0,
  latencyP95Ms: 0,
};

const EMPTY_COUNTERS: CounterView = {
  successfulReads: 0,
  failedReads: 0,
  retries: 0,
  protocolErrors: 0,
  reconnects: 0,
  connections: 0,
};

const EMPTY_HISTORY: ApiHistory = { clockSamples: [], healthOutcomes: [] };

export interface LiveSnapshot {
  link: LinkState;
  error: string | null;
  status: ApiGatewayStatus | null;
  history: ApiHistory | null;
  fleet: ApiFleet | null;
  events: LogEvent[];
  faults: ApiFaultMode | null;
  settingsError: string | null;
}

/**
 * The live source as telemetry. Before the first successful refresh every
 * field reads empty and `link` carries the reason, so cards never branch on
 * "is it loaded yet".
 */
export function liveTelemetry(snapshot: LiveSnapshot): Telemetry {
  const { status, link, events } = snapshot;
  const shared = {
    source: "live" as const,
    link,
    error: snapshot.error,
    events,
    faults: toFaultView(snapshot.faults),
    settingsError: snapshot.settingsError,
  };

  if (!status) {
    return {
      ...shared,
      editable: false,
      deviceName: null,
      running: false,
      connected: false,
      checksumMode: "sum",
      target: null,
      ticks: [],
      clock: EMPTY_CLOCK_REPORT,
      thresholds: { warnMs: 0, criticalMs: 0 },
      samples: [],
      health: EMPTY_HEALTH_VIEW,
      policy: { degradeAfter: 0, offlineAfter: 0, recoverAfter: 0 },
      counters: EMPTY_COUNTERS,
      schedule: { mode: "interval", intervalMs: 0, offsetMs: 0, nextPollAt: 0 },
      limits: { requestTimeoutMs: 0, connectTimeoutMs: 0, retryAttempts: 0, retryDelayMs: 0 },
      identity: null,
      lastDeviceTime: null,
      lastCycleAt: 0,
      fleet: null,
    };
  }

  const history = snapshot.history ?? EMPTY_HISTORY;
  return {
    ...shared,
    editable: link === "ready",
    deviceName: status.deviceName || status.deviceId || null,
    running: isRunningState(status.state),
    connected: status.connected,
    checksumMode: toChecksumMode(status.checksumMode),
    target: status.targetAddr || null,
    ticks: pollTicks(events, false),
    clock: toClockReport(status),
    thresholds: {
      warnMs: status.clock.warnThresholdMs,
      criticalMs: status.clock.criticalThresholdMs,
    },
    samples: toSkewSamples(history),
    health: toHealthView(status, history),
    policy: {
      degradeAfter: status.health.degradeAfter,
      offlineAfter: status.health.offlineAfter,
      recoverAfter: status.health.recoverAfter,
    },
    counters: toCounters(status),
    schedule: toSchedule(status),
    limits: {
      requestTimeoutMs: status.requestTimeoutMs,
      connectTimeoutMs: status.connectTimeoutMs,
      retryAttempts: status.retry.attempts,
      retryDelayMs: status.retry.delayMs,
    },
    identity: toIdentity(status),
    lastDeviceTime: status.lastDeviceTime ? instantToMs(status.lastDeviceTime) : null,
    lastCycleAt: instantToMs(status.lastSuccessfulReadTime),
    fleet: snapshot.fleet ? toFleet(snapshot.fleet) : null,
  };
}
