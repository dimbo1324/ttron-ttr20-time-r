import { create } from "zustand";
import {
  type RandomSource,
  runCycle,
  startBench,
  stopBench,
  tickBench,
} from "@/domain/bench/engine";
import {
  type BenchConfig,
  type BenchRuntime,
  type DeviceFaults,
  defaultConfig,
  initialRuntime,
} from "@/domain/bench/model";
import type { ChecksumMode, IdentityFields } from "@/domain/ft12";
import { toByte } from "@/domain/ft12";
import { nextPollAt } from "@/domain/monitoring";
import { applyBenchSettings, reschedules } from "@/telemetry/controls";
import type { SettingsPatch } from "@/telemetry/types";

export interface BenchDeps {
  now: () => number;
  random: RandomSource;
}

export interface BenchState {
  config: BenchConfig;
  runtime: BenchRuntime;
  setChecksumMode: (mode: ChecksumMode) => void;
  setAdapterAddress: (address: number) => void;
  patchFaults: (patch: Partial<DeviceFaults>) => void;
  setIdentity: (patch: Partial<IdentityFields>) => void;
  patchSettings: (patch: SettingsPatch) => void;
  start: () => void;
  stop: () => void;
  reset: () => void;
  clearEvents: () => void;
  /** Runs one cycle now, regardless of the schedule. */
  pollNow: () => void;
  tick: () => void;
}

/**
 * The bench as a store. All the behaviour is in the pure engine; this only
 * wires it to time and randomness, which are injectable for tests.
 */
export function createBenchStore(deps: BenchDeps = { now: Date.now, random: Math.random }) {
  return create<BenchState>()((set, get) => {
    const update = (runtime: BenchRuntime) => {
      if (runtime !== get().runtime) set({ runtime });
    };

    return {
      config: defaultConfig(),
      runtime: initialRuntime(deps.now()),

      setChecksumMode: (checksumMode) => set((s) => ({ config: { ...s.config, checksumMode } })),

      setAdapterAddress: (address) =>
        set((s) => ({ config: { ...s.config, adapterAddress: toByte(address) } })),

      patchFaults: (patch) =>
        set((s) => {
          const faults = { ...s.config.faults, ...patch };
          // Restarting the drift origin keeps the accumulated offset continuous
          // instead of retroactively rewriting how far the clock has wandered.
          const driftChanged =
            patch.clockDriftPerDayMs !== undefined &&
            patch.clockDriftPerDayMs !== s.config.faults.clockDriftPerDayMs;
          return {
            config: { ...s.config, faults },
            runtime: driftChanged ? { ...s.runtime, clockOrigin: deps.now() } : s.runtime,
          };
        }),

      setIdentity: (patch) =>
        set((s) => ({ config: { ...s.config, identity: { ...s.config.identity, ...patch } } })),

      patchSettings: (patch) =>
        set((s) => {
          const gateway = applyBenchSettings(s.config.gateway, patch);
          const replan = s.runtime.running && reschedules(patch);
          return {
            config: { ...s.config, gateway },
            runtime: replan
              ? {
                  ...s.runtime,
                  nextPollAt: nextPollAt(
                    deps.now(),
                    gateway.scheduleMode,
                    gateway.intervalMs,
                    gateway.offsetMs,
                  ),
                }
              : s.runtime,
          };
        }),

      start: () => update(startBench(get().config, get().runtime, deps.now())),
      stop: () => update(stopBench(get().runtime, deps.now())),
      reset: () => set({ runtime: initialRuntime(deps.now()) }),
      clearEvents: () => set((s) => ({ runtime: { ...s.runtime, events: [] } })),

      pollNow: () => {
        const { config, runtime } = get();
        if (runtime.running) update(runCycle(config, runtime, deps.now(), deps.random));
      },

      tick: () => update(tickBench(get().config, get().runtime, deps.now(), deps.random)),
    };
  });
}

export const useBenchStore = createBenchStore();
