import { describe, expect, it } from "vitest";
import { decodeFrame } from "@/domain/ft12";
import { MS_PER_DAY } from "@/domain/monitoring";
import {
  BASE_LATENCY_MS,
  deviceClock,
  RECONNECT_DELAY_MS,
  runCycle,
  startBench,
  stopBench,
  tickBench,
} from "./engine";
import {
  type BenchConfig,
  type BenchRuntime,
  defaultConfig,
  initialRuntime,
  MAX_EVENTS,
} from "./model";

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);
/** Never fragments, never corrupts, minimum jitter. */
const CLEAN = () => 0.999_999;
const ALWAYS = () => 0;

function config(patch: Partial<BenchConfig> = {}, faults: Partial<BenchConfig["faults"]> = {}) {
  const base = defaultConfig();
  return {
    ...base,
    ...patch,
    faults: { ...base.faults, ...faults },
    gateway: { ...base.gateway, identityProbe: false, ...patch.gateway },
  };
}

function started(cfg: BenchConfig): BenchRuntime {
  return startBench(cfg, initialRuntime(T0), T0);
}

describe("start and stop", () => {
  it("connects, logs the start and plans the first poll", () => {
    const cfg = config({ gateway: { ...defaultConfig().gateway, scheduleMode: "interval" } });
    const runtime = started(cfg);
    expect(runtime.running).toBe(true);
    expect(runtime.connected).toBe(true);
    expect(runtime.counters.connections).toBe(1);
    expect(runtime.nextPollAt).toBe(T0);
    expect(runtime.events).toMatchObject([{ id: 1, direction: "sys", note: "pollingStarted" }]);
    expect(runtime.nextEventId).toBe(2);
  });

  it("is idempotent", () => {
    const cfg = config();
    const runtime = started(cfg);
    expect(startBench(cfg, runtime, T0 + 1)).toBe(runtime);
    const stopped = stopBench(runtime, T0 + 2);
    expect(stopBench(stopped, T0 + 3)).toBe(stopped);
    expect(stopped.running).toBe(false);
    expect(stopped.events.at(-1)?.note).toBe("pollingStopped");
  });
});

describe("a healthy cycle", () => {
  const cfg = config();
  const result = runCycle(cfg, started(cfg), T0, CLEAN);

  it("sends one request and reads one valid answer", () => {
    const frames = result.events.filter((event) => event.bytes.length > 0);
    expect(frames.map((event) => event.direction)).toEqual(["tx", "rx"]);
    for (const frame of frames) expect(decodeFrame(frame.bytes, "sum").ok).toBe(true);
  });

  it("records a sample, a success and the next poll", () => {
    expect(result.counters.successfulReads).toBe(1);
    expect(result.counters.failedReads).toBe(0);
    expect(result.samples).toHaveLength(1);
    expect(result.health.state).toBe("online");
    expect(result.cycle).toBe(1);
    expect(result.nextPollAt).toBeGreaterThan(T0);
  });

  it("gives every row a unique, increasing id", () => {
    const ids = result.events.map((event) => event.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
    expect(result.nextEventId).toBe((ids.at(-1) ?? 0) + 1);
  });

  it("quantises device time to whole seconds", () => {
    expect((result.lastDeviceTime ?? 1) % 1000).toBe(0);
  });
});

describe("faults", () => {
  it("retries a silent device and gives up after the budget", () => {
    const cfg = config({}, { noResponse: true });
    const result = runCycle(cfg, started(cfg), T0, CLEAN);
    const errors = result.events.filter((event) => event.direction === "err");
    expect(errors).toHaveLength(cfg.gateway.retryAttempts + 1);
    expect(errors.every((event) => event.errorCode === "noResponse")).toBe(true);
    expect(result.counters.retries).toBe(cfg.gateway.retryAttempts);
    expect(result.counters.failedReads).toBe(1);
    expect(result.counters.exhaustedPolls).toBe(1);
  });

  it("backs off exponentially between retries", () => {
    const cfg = config({}, { noResponse: true });
    const requests = runCycle(cfg, started(cfg), T0, CLEAN).events.filter(
      (e) => e.direction === "tx",
    );
    const timeout = cfg.gateway.requestTimeoutMs;
    const delay = cfg.gateway.retryDelayMs;
    expect(requests.map((event) => event.at - T0)).toEqual([
      0,
      timeout + delay,
      2 * timeout + delay + 2 * delay,
    ]);
    expect(requests.map((event) => event.attempt)).toEqual([0, 1, 2]);
  });

  it("retries a corrupt answer on the same connection", () => {
    const cfg = config({}, { badChecksumProb: 1 });
    const result = runCycle(cfg, started(cfg), T0, ALWAYS);
    expect(result.counters.protocolErrors).toBe(cfg.gateway.retryAttempts + 1);
    expect(result.counters.reconnects).toBe(0);
    const corrupt = result.events.find((event) => event.direction === "rx");
    expect(corrupt && decodeFrame(corrupt.bytes, "sum").issues[0]?.code).toBe("invalidChecksum");
  });

  it("times out when the answer is slower than the request timeout", () => {
    const cfg = config({}, { responseDelayMs: 5_000 });
    const result = runCycle(cfg, started(cfg), T0, CLEAN);
    expect(result.events.filter((event) => event.errorCode === "timeout")).toHaveLength(3);
  });

  it("counts fragmentation delay towards the timeout", () => {
    const cfg = config({}, { fragmentProb: 1, fragmentDelayMs: 2_000 });
    expect(runCycle(cfg, started(cfg), T0, ALWAYS).counters.failedReads).toBe(1);
  });

  it("reconnects after the device drops the link, without retrying", () => {
    const cfg = config({}, { closeAfterRequest: true });
    const result = runCycle(cfg, started(cfg), T0, CLEAN);
    expect(result.events.filter((event) => event.direction === "tx")).toHaveLength(1);
    expect(result.counters.reconnects).toBe(1);
    expect(result.counters.exhaustedPolls).toBe(0);
    expect(result.counters.connections).toBe(2);
    const note = result.events.find((event) => event.note === "reconnected");
    expect(note?.at).toBe(T0 + BASE_LATENCY_MS + RECONNECT_DELAY_MS);
    expect(result.connected).toBe(true);
  });

  it("announces state transitions in the log", () => {
    const cfg = config({}, { noResponse: true });
    let runtime = started(cfg);
    for (let i = 0; i < cfg.gateway.policy.degradeAfter; i += 1) {
      runtime = runCycle(cfg, runtime, runtime.nextPollAt, CLEAN);
    }
    const notes = runtime.events.filter((event) => event.note === "deviceStateChanged");
    expect(notes.map((event) => event.noteArgs)).toEqual([{ from: "unknown", to: "degraded" }]);
  });
});

describe("identity probe", () => {
  it("reads the nameplate once per connection", () => {
    const cfg = config({ gateway: { ...defaultConfig().gateway, identityProbe: true } });
    const first = runCycle(cfg, started(cfg), T0, CLEAN);
    expect(first.identityRead).toEqual(cfg.identity);
    expect(first.events.filter((event) => event.command === "read-identity")).toHaveLength(2);
    const second = runCycle(cfg, first, first.nextPollAt, CLEAN);
    expect(second.events.filter((event) => event.command === "read-identity")).toHaveLength(2);
  });

  it("is skipped while the device is silent", () => {
    const cfg = config(
      { gateway: { ...defaultConfig().gateway, identityProbe: true } },
      { noResponse: true },
    );
    expect(runCycle(cfg, started(cfg), T0, CLEAN).identityRead).toBeNull();
  });
});

describe("ticking and bounds", () => {
  it("does nothing before the next poll or while stopped", () => {
    const cfg = config();
    const runtime = started(cfg);
    expect(tickBench(cfg, runtime, runtime.nextPollAt - 1, CLEAN)).toBe(runtime);
    const stopped = stopBench(runtime, T0);
    expect(tickBench(cfg, stopped, T0 + MS_PER_DAY, CLEAN)).toBe(stopped);
    expect(tickBench(cfg, runtime, runtime.nextPollAt, CLEAN).cycle).toBe(1);
  });

  it("keeps the log bounded", () => {
    const cfg = config({}, { noResponse: true });
    let runtime = started(cfg);
    for (let i = 0; i < 100; i += 1) runtime = runCycle(cfg, runtime, runtime.nextPollAt, CLEAN);
    expect(runtime.events.length).toBeLessThanOrEqual(MAX_EVENTS);
  });
});

describe("device clock", () => {
  it("adds the offset and the accumulated drift", () => {
    const faults = { ...defaultConfig().faults, clockOffsetMs: 500, clockDriftPerDayMs: 1_000 };
    expect(deviceClock(T0 + MS_PER_DAY, faults, T0)).toBe(T0 + MS_PER_DAY + 1_500);
  });
});
