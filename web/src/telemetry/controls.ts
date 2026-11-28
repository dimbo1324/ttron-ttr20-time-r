import type { ApiFaultMode, ApiGatewaySettings } from "@/api/schema";
import type { DeviceFaults, GatewaySettings } from "@/domain/bench/model";
import type { FaultView, SettingsPatch, Telemetry } from "./types";

/**
 * Translations between the console's control vocabulary and each source's.
 * Pure, so the routing hooks stay thin and every rule here is unit-tested.
 */

/**
 * Keeps a change from invalidating its neighbours: the offset and the request
 * timeout are both relative to the interval, and the gateway rejects the whole
 * update if either falls outside it.
 */
export function clampPatch(telemetry: Telemetry, patch: SettingsPatch): SettingsPatch {
  if (patch.intervalMs === undefined) return patch;
  const interval = patch.intervalMs;
  const offset = patch.offsetMs ?? telemetry.schedule.offsetMs;
  const timeout = patch.requestTimeoutMs ?? telemetry.limits.requestTimeoutMs;
  return {
    ...patch,
    offsetMs: offset < interval ? offset : 0,
    requestTimeoutMs: timeout < interval ? timeout : Math.floor(interval / 2),
  };
}

/** A full configuration for the gateway: the patch over what it runs now. */
export function toApiSettings(telemetry: Telemetry, patch: SettingsPatch): ApiGatewaySettings {
  const { schedule, limits, thresholds, policy } = telemetry;
  return {
    scheduleMode: patch.scheduleMode ?? schedule.mode,
    pollIntervalMs: patch.intervalMs ?? schedule.intervalMs,
    pollOffsetMs: patch.offsetMs ?? schedule.offsetMs,
    requestTimeoutMs: patch.requestTimeoutMs ?? limits.requestTimeoutMs,
    retryAttempts: patch.retryAttempts ?? limits.retryAttempts,
    retryDelayMs: patch.retryDelayMs ?? limits.retryDelayMs,
    clockWarnMs: patch.warnMs ?? thresholds.warnMs,
    clockCriticalMs: patch.criticalMs ?? thresholds.criticalMs,
    degradeAfter: patch.degradeAfter ?? policy.degradeAfter,
    offlineAfter: patch.offlineAfter ?? policy.offlineAfter,
    recoverAfter: patch.recoverAfter ?? policy.recoverAfter,
  };
}

/** The same patch merged into the bench's nested settings. */
export function applyBenchSettings(
  current: GatewaySettings,
  patch: SettingsPatch,
): GatewaySettings {
  return {
    ...current,
    scheduleMode: patch.scheduleMode ?? current.scheduleMode,
    intervalMs: patch.intervalMs ?? current.intervalMs,
    offsetMs: patch.offsetMs ?? current.offsetMs,
    requestTimeoutMs: patch.requestTimeoutMs ?? current.requestTimeoutMs,
    retryAttempts: patch.retryAttempts ?? current.retryAttempts,
    retryDelayMs: patch.retryDelayMs ?? current.retryDelayMs,
    thresholds: {
      warnMs: patch.warnMs ?? current.thresholds.warnMs,
      criticalMs: patch.criticalMs ?? current.thresholds.criticalMs,
    },
    policy: {
      degradeAfter: patch.degradeAfter ?? current.policy.degradeAfter,
      offlineAfter: patch.offlineAfter ?? current.policy.offlineAfter,
      recoverAfter: patch.recoverAfter ?? current.policy.recoverAfter,
    },
  };
}

/** Whether a patch moves the schedule, so the next poll has to be re-planned. */
export function reschedules(patch: SettingsPatch): boolean {
  return (
    patch.scheduleMode !== undefined ||
    patch.intervalMs !== undefined ||
    patch.offsetMs !== undefined
  );
}

/** Null clock fields mean "this source has no such control" and are dropped. */
export function toBenchFaults(patch: Partial<FaultView>): Partial<DeviceFaults> {
  const { clockOffsetMs, clockDriftPerDayMs, ...rest } = patch;
  const out: Partial<DeviceFaults> = { ...rest };
  if (clockOffsetMs !== null && clockOffsetMs !== undefined) out.clockOffsetMs = clockOffsetMs;
  if (clockDriftPerDayMs !== null && clockDriftPerDayMs !== undefined) {
    out.clockDriftPerDayMs = clockDriftPerDayMs;
  }
  return out;
}

/** A probability of exactly 1 also raises the emulator's "every frame" flag. */
export function toApiFaults(patch: Partial<FaultView>): Partial<ApiFaultMode> {
  const out: Partial<ApiFaultMode> = {};
  if (patch.responseDelayMs !== undefined) out.responseDelayMs = patch.responseDelayMs;
  if (patch.fragmentDelayMs !== undefined) out.fragmentDelayMs = patch.fragmentDelayMs;
  if (patch.noResponse !== undefined) out.noResponse = patch.noResponse;
  if (patch.closeAfterRequest !== undefined) out.closeAfterRequest = patch.closeAfterRequest;
  if (patch.badChecksumProb !== undefined) {
    out.corruptChecksumProbability = patch.badChecksumProb;
    out.corruptChecksum = patch.badChecksumProb >= 1;
  }
  if (patch.fragmentProb !== undefined) {
    out.fragmentProbability = patch.fragmentProb;
    out.fragmentResponse = patch.fragmentProb >= 1;
  }
  return out;
}

export type FaultPresetKey =
  | "healthy"
  | "noisyLine"
  | "slowDevice"
  | "driftingClock"
  | "deadDevice";

export interface FaultPreset {
  key: FaultPresetKey;
  faults: Partial<FaultView>;
  /** Needs clock controls, which only the bench has. */
  needsClock: boolean;
}

/** Every preset starts from here, so one preset cannot leak into the next. */
export const CLEARED_FAULTS: FaultView = {
  responseDelayMs: 0,
  badChecksumProb: 0,
  fragmentProb: 0,
  fragmentDelayMs: 40,
  noResponse: false,
  closeAfterRequest: false,
  clockOffsetMs: 0,
  clockDriftPerDayMs: 0,
};

export const FAULT_PRESETS: readonly FaultPreset[] = [
  { key: "healthy", faults: {}, needsClock: false },
  {
    key: "noisyLine",
    faults: { badChecksumProb: 0.35, fragmentProb: 0.25, fragmentDelayMs: 60 },
    needsClock: false,
  },
  { key: "slowDevice", faults: { responseDelayMs: 900 }, needsClock: false },
  {
    key: "driftingClock",
    faults: { clockOffsetMs: 4000, clockDriftPerDayMs: 45_000 },
    needsClock: true,
  },
  { key: "deadDevice", faults: { noResponse: true }, needsClock: false },
];

export function presetFaults(preset: FaultPreset): FaultView {
  return { ...CLEARED_FAULTS, ...preset.faults };
}
