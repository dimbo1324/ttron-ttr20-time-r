import {
  buildReadIdentityResponse,
  buildReadTimeResponse,
  buildRequest,
  encodeFrame,
  READ_IDENTITY,
  READ_TIME,
  REQUEST_CONTROL,
  RESPONSE_CONTROL,
} from "@/domain/ft12";
import {
  appendBounded,
  buildClockReport,
  firstPollAt,
  MS_PER_DAY,
  nextPollAt,
  recordOutcome,
  sampleSkew,
  truncateToSecond,
} from "@/domain/monitoring";
import { type EventErrorCode, type EventNote, type LogEvent, READ_TIME_COMMAND } from "../events";
import {
  type BenchConfig,
  type BenchRuntime,
  type DeviceFaults,
  MAX_EVENTS,
  MAX_SAMPLES,
} from "./model";

/** A source of uniform numbers in [0, 1); injected so cycles are reproducible in tests. */
export type RandomSource = () => number;

/** Line latency floor and jitter: a real RS-485/TCP hop is never instant. */
export const BASE_LATENCY_MS = 6;
export const JITTER_MS = 9;
/** Pause before a dropped link is re-established, so the reconnect is visible. */
export const RECONNECT_DELAY_MS = 300;
const READ_IDENTITY_COMMAND = "read-identity";
const CHECKSUM_CORRUPTION_MASK = 0xff;
const CHECKSUM_BYTE_FROM_END = 2;

/** Device wall clock at `now`: real time plus a constant offset and a drift. */
export function deviceClock(now: number, faults: DeviceFaults, origin: number): number {
  const elapsedDays = (now - origin) / MS_PER_DAY;
  return now + faults.clockOffsetMs + faults.clockDriftPerDayMs * elapsedDays;
}

/** Collects the rows of one cycle with consecutive ids. */
class EventLog {
  readonly rows: LogEvent[] = [];
  private nextId: number;

  constructor(
    firstId: number,
    private readonly cycle: number,
  ) {
    this.nextId = firstId;
  }

  get next(): number {
    return this.nextId;
  }

  add(row: Omit<LogEvent, "id" | "cycle"> & { cycle?: number }): void {
    this.rows.push({ cycle: this.cycle, ...row, id: this.nextId });
    this.nextId += 1;
  }

  frame(direction: "tx" | "rx", at: number, command: string, bytes: number[], attempt: number) {
    const source = direction === "tx" ? "gateway" : "device";
    this.add({ at, direction, source, command, bytes, attempt });
  }

  error(at: number, code: EventErrorCode, attempt: number, source: "gateway" | "device") {
    this.add({
      at,
      direction: "err",
      source,
      command: READ_TIME_COMMAND,
      bytes: [],
      errorCode: code,
      attempt,
    });
  }

  note(at: number, note: EventNote, command: string, noteArgs?: { from: string; to: string }) {
    this.add({
      at,
      direction: "sys",
      source: "gateway",
      command,
      bytes: [],
      note,
      noteArgs,
      attempt: 0,
    });
  }
}

function systemEvent(
  runtime: BenchRuntime,
  at: number,
  note: EventNote,
  command: string,
): Pick<BenchRuntime, "events" | "nextEventId"> {
  const log = new EventLog(runtime.nextEventId, runtime.cycle);
  log.note(at, note, command);
  return { events: appendBounded(runtime.events, log.rows, MAX_EVENTS), nextEventId: log.next };
}

export function startBench(config: BenchConfig, runtime: BenchRuntime, now: number): BenchRuntime {
  if (runtime.running) return runtime;
  const { scheduleMode, intervalMs, offsetMs } = config.gateway;
  return {
    ...runtime,
    ...systemEvent(runtime, now, "pollingStarted", "connect"),
    running: true,
    connected: true,
    counters: { ...runtime.counters, connections: runtime.counters.connections + 1 },
    nextPollAt: firstPollAt(now, scheduleMode, intervalMs, offsetMs),
  };
}

export function stopBench(runtime: BenchRuntime, now: number): BenchRuntime {
  if (!runtime.running) return runtime;
  return {
    ...runtime,
    ...systemEvent(runtime, now, "pollingStopped", "disconnect"),
    running: false,
    connected: false,
    identityRead: null,
  };
}

function lineLatency(random: RandomSource, faults: DeviceFaults): number {
  return BASE_LATENCY_MS + random() * JITTER_MS + faults.responseDelayMs;
}

interface AttemptOutcome {
  cursor: number;
  done: boolean;
  dropped: boolean;
  sample?: { requestedAt: number; deviceTime: number; latency: number };
}

/** One read-time attempt; mutates only `log` and `counters`. */
function runAttempt(
  config: BenchConfig,
  runtime: BenchRuntime,
  log: EventLog,
  counters: BenchRuntime["counters"],
  random: RandomSource,
  attempt: number,
  start: number,
): AttemptOutcome {
  const { faults, gateway, checksumMode, adapterAddress } = config;
  const requestedAt = start;
  const request = encodeFrame(
    REQUEST_CONTROL,
    adapterAddress,
    buildRequest(READ_TIME),
    checksumMode,
  );
  log.frame("tx", requestedAt, READ_TIME_COMMAND, request, attempt);

  if (faults.closeAfterRequest) {
    const at = requestedAt + BASE_LATENCY_MS;
    log.error(at, "connectionClosed", attempt, "device");
    counters.reconnects += 1;
    return { cursor: at, done: true, dropped: true };
  }

  if (faults.noResponse) {
    const at = requestedAt + gateway.requestTimeoutMs;
    log.error(at, "noResponse", attempt, "gateway");
    return { cursor: at, done: false, dropped: false };
  }

  const fragmented = random() < faults.fragmentProb;
  const latency = lineLatency(random, faults) + (fragmented ? faults.fragmentDelayMs : 0);
  if (latency > gateway.requestTimeoutMs) {
    const at = requestedAt + gateway.requestTimeoutMs;
    log.error(at, "timeout", attempt, "gateway");
    return { cursor: at, done: false, dropped: false };
  }

  const receivedAt = requestedAt + latency;
  const deviceTime = deviceClock(receivedAt, faults, runtime.clockOrigin);
  const response = encodeFrame(
    RESPONSE_CONTROL,
    adapterAddress,
    buildReadTimeResponse(new Date(deviceTime)),
    checksumMode,
  );

  if (random() < faults.badChecksumProb) {
    const corrupt = [...response];
    const index = corrupt.length - CHECKSUM_BYTE_FROM_END;
    corrupt[index] = ((corrupt[index] ?? 0) ^ CHECKSUM_CORRUPTION_MASK) & CHECKSUM_CORRUPTION_MASK;
    log.add({
      at: receivedAt,
      direction: "rx",
      source: "device",
      command: READ_TIME_COMMAND,
      bytes: corrupt,
      attempt,
      latencyMs: latency,
    });
    log.error(receivedAt, "invalidChecksum", attempt, "gateway");
    counters.protocolErrors += 1;
    return { cursor: receivedAt, done: false, dropped: false };
  }

  log.add({
    at: receivedAt,
    direction: "rx",
    source: "device",
    command: READ_TIME_COMMAND,
    bytes: response,
    attempt,
    latencyMs: latency,
  });
  // The wire carries whole seconds; that quantisation is part of the measured skew.
  return {
    cursor: receivedAt,
    done: true,
    dropped: false,
    sample: { requestedAt, deviceTime: truncateToSecond(deviceTime), latency },
  };
}

/** The identity probe runs once per connection and never fails a poll. */
function probeIdentity(
  config: BenchConfig,
  log: EventLog,
  random: RandomSource,
  at: number,
): number {
  const { checksumMode, adapterAddress, faults, identity } = config;
  log.frame(
    "tx",
    at,
    READ_IDENTITY_COMMAND,
    encodeFrame(REQUEST_CONTROL, adapterAddress, buildRequest(READ_IDENTITY), checksumMode),
    0,
  );
  const latency = lineLatency(random, faults);
  const response = encodeFrame(
    RESPONSE_CONTROL,
    adapterAddress,
    buildReadIdentityResponse(identity),
    checksumMode,
  );
  log.add({
    at: at + latency,
    direction: "rx",
    source: "device",
    command: READ_IDENTITY_COMMAND,
    bytes: response,
    attempt: 0,
    latencyMs: latency,
  });
  return at + latency;
}

/**
 * One polling cycle with in-session retries, resolved at a single instant with
 * simulated timestamps. A corrupt or late frame is retried on the same
 * connection; a dropped connection ends the cycle and forces a reconnect.
 */
export function runCycle(
  config: BenchConfig,
  runtime: BenchRuntime,
  now: number,
  random: RandomSource = Math.random,
): BenchRuntime {
  const { faults, gateway } = config;
  const cycle = runtime.cycle + 1;
  const log = new EventLog(runtime.nextEventId, cycle);
  const counters = { ...runtime.counters };

  let cursor = now;
  let identityRead = runtime.identityRead;
  if (
    gateway.identityProbe &&
    identityRead === null &&
    !faults.noResponse &&
    !faults.closeAfterRequest
  ) {
    cursor = probeIdentity(config, log, random, cursor);
    identityRead = { ...config.identity };
  }

  let outcome: AttemptOutcome = { cursor, done: false, dropped: false };
  for (let attempt = 0; attempt <= gateway.retryAttempts; attempt += 1) {
    if (attempt > 0) {
      counters.retries += 1;
      cursor += gateway.retryDelayMs * 2 ** (attempt - 1);
    }
    outcome = runAttempt(config, runtime, log, counters, random, attempt, cursor);
    cursor = outcome.cursor;
    if (outcome.done) break;
  }

  const succeeded = outcome.sample !== undefined;
  let samples = runtime.samples;
  let lastDeviceTime = runtime.lastDeviceTime;
  if (outcome.sample) {
    const { requestedAt, deviceTime } = outcome.sample;
    samples = appendBounded(samples, [sampleSkew(requestedAt, cursor, deviceTime)], MAX_SAMPLES);
    lastDeviceTime = deviceTime;
    counters.successfulReads += 1;
  } else {
    counters.failedReads += 1;
    if (!outcome.dropped) counters.exhaustedPolls += 1;
  }

  const health = recordOutcome(
    runtime.health,
    succeeded,
    gateway.policy,
    outcome.sample?.latency ?? 0,
  );
  if (health.state !== runtime.health.state) {
    log.note(cursor, "deviceStateChanged", "device-state", {
      from: runtime.health.state,
      to: health.state,
    });
  }

  const previousClock = buildClockReport(runtime.samples, gateway.thresholds).state;
  const currentClock = buildClockReport(samples, gateway.thresholds).state;
  if (currentClock !== previousClock) {
    log.note(cursor, "clockStateChanged", "clock-state", { from: previousClock, to: currentClock });
  }

  if (outcome.dropped) {
    log.note(cursor + RECONNECT_DELAY_MS, "reconnected", "reconnect");
    counters.connections += 1;
    identityRead = null;
  }

  return {
    ...runtime,
    connected: true,
    cycle,
    counters,
    health,
    samples,
    lastDeviceTime,
    identityRead,
    lastCycleAt: cursor,
    events: appendBounded(runtime.events, log.rows, MAX_EVENTS),
    nextEventId: log.next,
    nextPollAt: nextPollAt(
      Math.max(now, cursor),
      gateway.scheduleMode,
      gateway.intervalMs,
      gateway.offsetMs,
    ),
  };
}

/** Advances the simulation to `now`; a no-op until the next poll instant. */
export function tickBench(
  config: BenchConfig,
  runtime: BenchRuntime,
  now: number,
  random: RandomSource = Math.random,
): BenchRuntime {
  if (!runtime.running || now < runtime.nextPollAt) return runtime;
  return runCycle(config, runtime, now, random);
}
