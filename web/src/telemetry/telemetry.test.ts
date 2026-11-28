import { describe, expect, it } from "vitest";
import { fleetSchema, historySchema } from "@/api/schema";
import { defaultConfig, initialRuntime } from "@/domain/bench/model";
import { EMPTY_CLOCK_REPORT } from "@/domain/monitoring";
import { apiFaults, apiStatus } from "@/test/fixtures";
import {
  applyBenchSettings,
  CLEARED_FAULTS,
  clampPatch,
  FAULT_PRESETS,
  presetFaults,
  reschedules,
  toApiFaults,
  toApiSettings,
  toBenchFaults,
} from "./controls";
import { benchHealth, benchTelemetry } from "./fromBench";
import {
  classifyError,
  type LiveSnapshot,
  liveTelemetry,
  toChecksumMode,
  toFaultView,
  toFleet,
  toLogEvent,
  toLogEvents,
} from "./fromLive";
import { countActiveFaults } from "./types";

const EMPTY_SNAPSHOT: LiveSnapshot = {
  link: "connecting",
  error: null,
  status: null,
  history: null,
  fleet: null,
  events: [],
  faults: null,
  settingsError: null,
};

describe("live events", () => {
  it("maps direction, source, bytes and error codes", () => {
    const event = toLogEvent({
      id: 4,
      timestamp: "1970-01-01T00:00:02Z",
      source: "",
      service: "",
      direction: "err",
      remoteAddr: "",
      checksumMode: "sum",
      rawHex: "",
      command: "read-time",
      error: "read: invalid checksum",
      message: "",
    });
    expect(event).toMatchObject({
      id: 4,
      at: 2000,
      direction: "err",
      source: "gateway",
      errorCode: "invalidChecksum",
      detail: "read: invalid checksum",
      cycle: 0,
      attempt: 0,
    });
  });

  it("puts RX rows in the device lane and parses their hex", () => {
    const event = toLogEvent({
      id: 1,
      direction: "RX",
      rawHex: "68 03 68",
    } as never);
    expect(event.source).toBe("device");
    expect(event.bytes).toEqual([0x68, 0x03, 0x68]);
  });

  it("falls back to SYS for an unknown direction", () => {
    expect(toLogEvent({ id: 1, direction: "SIDEWAYS", rawHex: "" } as never).direction).toBe("sys");
  });

  it("sorts oldest first, by id within an instant", () => {
    const events = toLogEvents([
      { id: 2, timestamp: "1970-01-01T00:00:01Z", direction: "TX", rawHex: "" },
      { id: 1, timestamp: "1970-01-01T00:00:01Z", direction: "TX", rawHex: "" },
      { id: 3, timestamp: "1970-01-01T00:00:00Z", direction: "TX", rawHex: "" },
    ] as never);
    expect(events.map((event) => event.id)).toEqual([3, 1, 2]);
  });

  it("classifies only the faults it has words for", () => {
    expect(classifyError("no response frame")).toBe("noResponse");
    expect(classifyError("context deadline exceeded")).toBe("timeout");
    expect(classifyError("read tcp: EOF")).toBe("connectionClosed");
    expect(classifyError("something new")).toBeUndefined();
    expect(toChecksumMode("crc16")).toBe("crc16");
    expect(toChecksumMode("unspecified")).toBe("sum");
  });
});

describe("live telemetry", () => {
  it("reads empty but complete before the first status", () => {
    const telemetry = liveTelemetry({ ...EMPTY_SNAPSHOT, link: "unreachable", error: "down" });
    expect(telemetry).toMatchObject({
      source: "live",
      link: "unreachable",
      error: "down",
      editable: false,
      running: false,
      fleet: null,
      identity: null,
    });
    expect(telemetry.clock).toBe(EMPTY_CLOCK_REPORT);
  });

  it("projects a status onto every readout", () => {
    const history = historySchema.parse({
      clockSamples: [{ at: "1970-01-01T00:00:01Z", skewMs: 5, roundTripMs: 2 }],
      healthOutcomes: [{ success: true }, { success: false }],
    });
    const telemetry = liveTelemetry({
      ...EMPTY_SNAPSHOT,
      link: "ready",
      status: apiStatus(),
      history,
    });
    expect(telemetry.editable).toBe(true);
    expect(telemetry.running).toBe(true);
    expect(telemetry.deviceName).toBe("Meter 1");
    expect(telemetry.checksumMode).toBe("crc16");
    expect(telemetry.clock).toMatchObject({ state: "warn", skewMs: 2500, fit: 0.9 });
    expect(telemetry.thresholds).toEqual({ warnMs: 2000, criticalMs: 30000 });
    expect(telemetry.samples).toEqual([{ at: 1000, skewMs: 5, roundTripMs: 2 }]);
    expect(telemetry.health.window).toEqual([true, false]);
    expect(telemetry.counters).toEqual({
      successfulReads: 10,
      failedReads: 2,
      retries: 7,
      protocolErrors: 3,
      reconnects: 1,
      connections: 4,
    });
    expect(telemetry.schedule).toMatchObject({ mode: "aligned", intervalMs: 5000, offsetMs: 1000 });
    expect(telemetry.limits.retryAttempts).toBe(2);
    expect(telemetry.identity).toEqual({ model: "TTR20", serial: "SN-9", firmware: "2.0" });
  });

  it("keeps settings read-only unless the link is ready", () => {
    expect(
      liveTelemetry({ ...EMPTY_SNAPSHOT, link: "connecting", status: apiStatus() }).editable,
    ).toBe(false);
  });

  it("falls back to the polling interval and hides an unknown identity", () => {
    const status = apiStatus({ pollingIntervalMs: 3000, schedule: {}, identity: { known: false } });
    const telemetry = liveTelemetry({ ...EMPTY_SNAPSHOT, link: "ready", status });
    expect(telemetry.schedule.intervalMs).toBe(3000);
    expect(telemetry.identity).toBeNull();
  });

  it("maps the fleet and its summary", () => {
    const fleet = toFleet(
      fleetSchema.parse({
        summary: { online: 1, worstClockSkewMs: -40, worstClockDeviceId: "b" },
        devices: [
          { deviceId: "a", state: "running", health: { state: "online" } },
          {
            deviceId: "b",
            deviceName: "Bee",
            state: "stopped",
            clock: { state: "critical", skewMs: -40 },
          },
        ],
      }),
    );
    expect(fleet.devices.map((device) => [device.name, device.running, device.clock])).toEqual([
      ["a", true, "unknown"],
      ["Bee", false, "critical"],
    ]);
    expect(fleet.worstSkewMs).toBe(-40);
  });
});

describe("fault translation", () => {
  it("treats a bare flag as certainty but keeps a real probability", () => {
    expect(toFaultView(apiFaults({ corruptChecksum: true }))?.badChecksumProb).toBe(1);
    expect(
      toFaultView(apiFaults({ corruptChecksum: true, corruptChecksumProbability: 0.35 }))
        ?.badChecksumProb,
    ).toBe(0.35);
    expect(toFaultView(apiFaults({ fragmentResponse: true }))?.fragmentProb).toBe(1);
    expect(toFaultView(null)).toBeNull();
    expect(toFaultView(apiFaults())?.clockOffsetMs).toBeNull();
  });

  it("raises the emulator flag only at a probability of one", () => {
    expect(toApiFaults({ badChecksumProb: 0.5 })).toEqual({
      corruptChecksumProbability: 0.5,
      corruptChecksum: false,
    });
    expect(toApiFaults({ fragmentProb: 1, noResponse: true })).toEqual({
      fragmentProbability: 1,
      fragmentResponse: true,
      noResponse: true,
    });
    expect(toApiFaults({ clockOffsetMs: 5 })).toEqual({});
  });

  it("drops null clock fields for the bench", () => {
    expect(toBenchFaults({ clockOffsetMs: null, responseDelayMs: 5 })).toEqual({
      responseDelayMs: 5,
    });
    expect(toBenchFaults({ clockDriftPerDayMs: 10 })).toEqual({ clockDriftPerDayMs: 10 });
  });

  it("starts every preset from a clean slate", () => {
    const dead = FAULT_PRESETS.find((preset) => preset.key === "deadDevice");
    expect(dead && presetFaults(dead)).toEqual({ ...CLEARED_FAULTS, noResponse: true });
    expect(FAULT_PRESETS.filter((preset) => preset.needsClock).map((p) => p.key)).toEqual([
      "driftingClock",
    ]);
  });

  it("counts active faults, ignoring unknown clock controls", () => {
    expect(countActiveFaults(null)).toBe(0);
    expect(countActiveFaults(CLEARED_FAULTS)).toBe(0);
    expect(countActiveFaults({ ...CLEARED_FAULTS, noResponse: true, clockOffsetMs: null })).toBe(1);
    expect(
      countActiveFaults({ ...CLEARED_FAULTS, clockDriftPerDayMs: 5, responseDelayMs: 1 }),
    ).toBe(2);
  });
});

describe("settings translation", () => {
  const live = liveTelemetry({
    ...EMPTY_SNAPSHOT,
    link: "ready",
    status: apiStatus({ requestTimeoutMs: 1500 }),
  });

  it("pulls offset and timeout inside a shorter interval", () => {
    expect(clampPatch(live, { intervalMs: 1000 })).toEqual({
      intervalMs: 1000,
      offsetMs: 0,
      requestTimeoutMs: 500,
    });
    expect(clampPatch(live, { intervalMs: 60_000 })).toEqual({
      intervalMs: 60_000,
      offsetMs: 1000,
      requestTimeoutMs: 1500,
    });
    expect(clampPatch(live, { retryAttempts: 1 })).toEqual({ retryAttempts: 1 });
  });

  it("builds a whole configuration from a patch over the current one", () => {
    expect(toApiSettings(live, { warnMs: 500 })).toEqual({
      scheduleMode: "aligned",
      pollIntervalMs: 5000,
      pollOffsetMs: 1000,
      requestTimeoutMs: 1500,
      retryAttempts: 2,
      retryDelayMs: 200,
      clockWarnMs: 500,
      clockCriticalMs: 30000,
      degradeAfter: 3,
      offlineAfter: 10,
      recoverAfter: 2,
    });
  });

  it("merges into the bench's nested settings without losing siblings", () => {
    const current = defaultConfig().gateway;
    const next = applyBenchSettings(current, { criticalMs: 60_000, recoverAfter: 5 });
    expect(next.thresholds).toEqual({ warnMs: current.thresholds.warnMs, criticalMs: 60_000 });
    expect(next.policy).toEqual({ ...current.policy, recoverAfter: 5 });
    expect(next.intervalMs).toBe(current.intervalMs);
  });

  it("knows which patches move the schedule", () => {
    expect(reschedules({ offsetMs: 1 })).toBe(true);
    expect(reschedules({ warnMs: 1 })).toBe(false);
  });
});

describe("bench telemetry", () => {
  it("is always ready and editable, with no fleet", () => {
    const config = defaultConfig();
    const telemetry = benchTelemetry(config, initialRuntime(0), EMPTY_CLOCK_REPORT);
    expect(telemetry).toMatchObject({
      source: "bench",
      link: "ready",
      editable: true,
      fleet: null,
    });
    expect(telemetry.faults?.clockOffsetMs).toBe(0);
    expect(telemetry.limits.connectTimeoutMs).toBe(0);
  });

  it("folds availability and percentiles out of the window", () => {
    const runtime = initialRuntime(0);
    const health = benchHealth({
      ...runtime,
      health: { ...runtime.health, window: [true, true, false, true], latencies: [10, 20, 30] },
    });
    expect(health.availability).toBe(0.75);
    expect(health.latencyP50Ms).toBe(20);
    expect(health.latencyP95Ms).toBe(30);
    expect(health.windowSamples).toBe(4);
  });
});
