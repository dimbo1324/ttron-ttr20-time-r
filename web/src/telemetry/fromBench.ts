import type { BenchConfig, BenchRuntime } from "@/domain/bench/model";
import { pollTicks } from "@/domain/events";
import { availability, type ClockReport, percentile } from "@/domain/monitoring";
import type { FaultView, HealthView, Telemetry } from "./types";

const P50 = 0.5;
const P95 = 0.95;

export function benchHealth(runtime: BenchRuntime): HealthView {
  const { health } = runtime;
  return {
    state: health.state,
    availability: availability(health.window),
    window: health.window,
    windowSamples: health.window.length,
    consecutiveFailures: health.consecutiveFailures,
    consecutiveSuccesses: health.consecutiveSuccesses,
    latencyP50Ms: percentile(health.latencies, P50),
    latencyP95Ms: percentile(health.latencies, P95),
  };
}

export function benchFaults(config: BenchConfig): FaultView {
  return { ...config.faults };
}

/**
 * The bench in the console's vocabulary. The clock report is passed in so the
 * caller can memoise it on the sample window.
 */
export function benchTelemetry(
  config: BenchConfig,
  runtime: BenchRuntime,
  clock: ClockReport,
): Telemetry {
  const { gateway } = config;
  const { counters } = runtime;
  return {
    source: "bench",
    link: "ready",
    error: null,
    editable: true,
    deviceName: null,
    running: runtime.running,
    connected: runtime.connected,
    checksumMode: config.checksumMode,
    target: null,
    events: runtime.events,
    // Retries are requests but not schedule events; the bench numbers them.
    ticks: pollTicks(runtime.events, true),
    clock,
    thresholds: gateway.thresholds,
    samples: runtime.samples,
    health: benchHealth(runtime),
    policy: gateway.policy,
    counters: {
      successfulReads: counters.successfulReads,
      failedReads: counters.failedReads,
      retries: counters.retries,
      protocolErrors: counters.protocolErrors,
      reconnects: counters.reconnects,
      connections: counters.connections,
    },
    schedule: {
      mode: gateway.scheduleMode,
      intervalMs: gateway.intervalMs,
      offsetMs: gateway.offsetMs,
      nextPollAt: runtime.nextPollAt,
    },
    limits: {
      requestTimeoutMs: gateway.requestTimeoutMs,
      // The bench dials no socket, so there is no connect timeout to report.
      connectTimeoutMs: 0,
      retryAttempts: gateway.retryAttempts,
      retryDelayMs: gateway.retryDelayMs,
    },
    identity: runtime.identityRead,
    lastDeviceTime: runtime.lastDeviceTime,
    lastCycleAt: runtime.lastCycleAt,
    fleet: null,
    faults: benchFaults(config),
    settingsError: null,
  };
}
