import { useEffect, useMemo } from "react";
import { buildClockReport } from "@/domain/monitoring";
import { useBenchStore } from "@/store/benchStore";
import { useLiveStore } from "@/store/liveStore";
import { usePreferences } from "@/store/preferences";
import { clampPatch, toApiFaults, toApiSettings, toBenchFaults } from "./controls";
import { benchTelemetry } from "./fromBench";
import { liveTelemetry } from "./fromLive";
import type { FaultView, SettingsPatch, Telemetry } from "./types";

/** How often the live source re-reads the gateway. */
export const LIVE_REFRESH_MS = 1000;
/** How often the bench is advanced; the engine no-ops until the next poll. */
export const BENCH_TICK_MS = 120;

function useBenchTelemetry(): Telemetry {
  const config = useBenchStore((s) => s.config);
  const runtime = useBenchStore((s) => s.runtime);
  const clock = useMemo(
    () => buildClockReport(runtime.samples, config.gateway.thresholds),
    [runtime.samples, config.gateway.thresholds],
  );
  return useMemo(() => benchTelemetry(config, runtime, clock), [config, runtime, clock]);
}

function useLiveTelemetry(): Telemetry {
  const link = useLiveStore((s) => s.link);
  const error = useLiveStore((s) => s.error);
  const status = useLiveStore((s) => s.status);
  const history = useLiveStore((s) => s.history);
  const fleet = useLiveStore((s) => s.fleet);
  const events = useLiveStore((s) => s.events);
  const faults = useLiveStore((s) => s.faults);
  const settingsError = useLiveStore((s) => s.settingsError);
  return useMemo(
    () => liveTelemetry({ link, error, status, history, fleet, events, faults, settingsError }),
    [link, error, status, history, fleet, events, faults, settingsError],
  );
}

/**
 * The one place a card asks what is happening. Both sources are subscribed
 * (hooks cannot sit behind a branch); only the selected one is returned.
 */
export function useTelemetry(): Telemetry {
  const source = usePreferences((s) => s.source);
  const bench = useBenchTelemetry();
  const live = useLiveTelemetry();
  return source === "live" ? live : bench;
}

/**
 * Drives whichever source is selected; mounted once by the app. Switching
 * source tears one loop down before the other starts, so a bench never ticks
 * behind a live view.
 */
export function useTelemetryEngine(): void {
  const source = usePreferences((s) => s.source);
  const running = useBenchStore((s) => s.runtime.running);

  useEffect(() => {
    if (source !== "bench" || !running) return;
    const id = window.setInterval(() => useBenchStore.getState().tick(), BENCH_TICK_MS);
    return () => window.clearInterval(id);
  }, [source, running]);

  useEffect(() => {
    if (source !== "live") return;
    const live = useLiveStore.getState();
    void live.refresh();
    void live.loadFaults();
    const id = window.setInterval(() => void useLiveStore.getState().refresh(), LIVE_REFRESH_MS);
    return () => {
      window.clearInterval(id);
      useLiveStore.getState().reset();
    };
  }, [source]);
}

export interface PollingControls {
  start: () => void;
  stop: () => void;
  /** Bench only: a console must not make a running gateway forget its counters. */
  reset: (() => void) | null;
  busy: boolean;
}

export function usePollingControls(): PollingControls {
  const source = usePreferences((s) => s.source);
  const busy = useLiveStore((s) => s.busy);
  if (source === "live") {
    const live = useLiveStore.getState();
    return { start: () => void live.start(), stop: () => void live.stop(), reset: null, busy };
  }
  const bench = useBenchStore.getState();
  return { start: bench.start, stop: bench.stop, reset: bench.reset, busy: false };
}

export interface SettingsControls {
  apply: (patch: SettingsPatch) => void;
  writable: boolean;
  busy: boolean;
}

export function useSettingsControls(telemetry: Telemetry): SettingsControls {
  const busy = useLiveStore((s) => s.busy);
  if (telemetry.source === "live") {
    return {
      writable: telemetry.editable,
      busy,
      apply: (patch) =>
        void useLiveStore
          .getState()
          .setSettings(toApiSettings(telemetry, clampPatch(telemetry, patch))),
    };
  }
  return {
    writable: true,
    busy: false,
    apply: (patch) => useBenchStore.getState().patchSettings(clampPatch(telemetry, patch)),
  };
}

export interface FaultControls {
  apply: (patch: Partial<FaultView>) => void;
  writable: boolean;
  /** Whether the source can move the device clock at all. */
  clockEditable: boolean;
}

export function useFaultControls(telemetry: Telemetry): FaultControls {
  if (telemetry.source === "live") {
    return {
      writable: telemetry.faults !== null,
      clockEditable: false,
      apply: (patch) => void useLiveStore.getState().setFaults(toApiFaults(patch)),
    };
  }
  return {
    writable: true,
    clockEditable: true,
    apply: (patch) => useBenchStore.getState().patchFaults(toBenchFaults(patch)),
  };
}
