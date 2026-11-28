import { create } from "zustand";
import { type ApiClient, ApiError, api } from "@/api/client";
import type { ApiFaultMode, ApiGatewaySettings } from "@/api/schema";
import { appendBounded } from "@/domain/monitoring";
import { type LiveSnapshot, toLogEvents } from "@/telemetry/fromLive";
import type { LinkState } from "@/telemetry/types";

/** How many log rows one refresh asks the gateway for. */
export const LIVE_EVENT_LIMIT = 200;
/** How many rows the console keeps, matching the bench. */
export const LIVE_MAX_EVENTS = 400;
/** Quiet period before a fault change is sent to the emulator. */
export const FAULT_WRITE_DEBOUNCE_MS = 250;

export interface LiveState extends LiveSnapshot {
  /** True while a command (start, stop, fault or settings change) is in flight. */
  busy: boolean;
  refresh: () => Promise<void>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  loadFaults: () => Promise<void>;
  setFaults: (patch: Partial<ApiFaultMode>) => Promise<void>;
  setSettings: (settings: ApiGatewaySettings) => Promise<void>;
  /** Cancels whatever is in flight and forgets everything. */
  reset: () => void;
}

const EMPTY: LiveSnapshot & { busy: boolean } = {
  link: "connecting",
  error: null,
  status: null,
  history: null,
  fleet: null,
  events: [],
  faults: null,
  settingsError: null,
  busy: false,
};

export function describeFailure(cause: unknown): { link: LinkState; error: string } {
  if (cause instanceof ApiError) {
    return { link: cause.offline ? "unreachable" : "ready", error: cause.message };
  }
  return { link: "unreachable", error: cause instanceof Error ? cause.message : "unknown error" };
}

async function settle<T>(
  promise: Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; cause: unknown }> {
  try {
    return { ok: true, value: await promise };
  } catch (cause) {
    return { ok: false, cause };
  }
}

/**
 * The live source: a poller over the HTTP API.
 *
 * One refresh fetches status, log, history and fleet in parallel and commits
 * them together. Only the status decides whether the link is up: older
 * gateways answer 404 for the newer endpoints, which is not an outage.
 *
 * A generation counter discards answers that arrive after a newer refresh or
 * after `reset`, so a slow response can never overwrite a fresher one.
 */
export function createLiveStore(client: ApiClient = api) {
  return create<LiveState>()((set, get) => {
    let generation = 0;
    let inFlight = false;
    let controller = new AbortController();
    let faultTimer: ReturnType<typeof setTimeout> | null = null;
    let releasePending: (() => void) | null = null;
    /** The last fault mode the emulator confirmed, to roll back to on refusal. */
    let confirmedFaults: ApiFaultMode | null = null;

    const cancelPendingFaultWrite = () => {
      if (faultTimer !== null) clearTimeout(faultTimer);
      faultTimer = null;
      releasePending?.();
      releasePending = null;
    };

    const runCommand = async (command: () => Promise<Partial<LiveState>>) => {
      const owner = generation;
      set({ busy: true });
      try {
        const patch = await command();
        if (owner === generation) set(patch);
      } catch (cause) {
        if (owner === generation) set(describeFailure(cause));
      } finally {
        if (owner === generation) set({ busy: false });
      }
    };

    return {
      ...EMPTY,

      refresh: async () => {
        if (inFlight) return;
        inFlight = true;
        const owner = generation;
        const { signal } = controller;
        try {
          const [status, events, history, fleet] = await Promise.all([
            settle(client.gatewayStatus(signal)),
            client.gatewayEvents(LIVE_EVENT_LIMIT, signal).catch(() => null),
            client.gatewayHistory(signal).catch(() => null),
            client.gatewayFleet(signal).catch(() => null),
          ]);
          if (owner !== generation) return;

          if (!status.ok) {
            // Everything describing "now" goes with the status; the log stays,
            // because its rows carry their own timestamps.
            set({ ...describeFailure(status.cause), status: null, history: null, fleet: null });
            return;
          }

          set((state) => ({
            link: "ready",
            error: status.value.lastError || null,
            status: status.value,
            history: history ?? state.history,
            fleet: fleet ?? state.fleet,
            events: events ? appendBounded([], toLogEvents(events), LIVE_MAX_EVENTS) : state.events,
          }));
        } finally {
          // A refresh orphaned by `reset` must not release the new generation's slot.
          if (owner === generation) inFlight = false;
        }
      },

      start: () =>
        runCommand(async () => ({
          status: await client.startPolling(controller.signal),
          link: "ready",
          error: null,
        })),

      stop: () =>
        runCommand(async () => ({
          status: await client.stopPolling(controller.signal),
          link: "ready",
          error: null,
        })),

      loadFaults: async () => {
        const owner = generation;
        try {
          const faults = await client.faultMode(controller.signal);
          if (owner === generation) set({ faults });
        } catch {
          // The emulator is a separate process; its absence is not a gateway outage.
        }
      },

      setFaults: (patch) => {
        const current = get().faults;
        if (!current) return Promise.resolve();
        // Optimistic: a fault is reversible and a slider that waits feels broken.
        // The write is debounced, so dragging a slider sends one request, not fifty.
        confirmedFaults ??= current;
        set({ faults: { ...current, ...patch } });
        cancelPendingFaultWrite();

        return new Promise<void>((resolve) => {
          releasePending = resolve;
          faultTimer = setTimeout(() => {
            faultTimer = null;
            releasePending = null;
            const next = get().faults;
            const rollback = confirmedFaults;
            confirmedFaults = null;
            if (!next) return resolve();
            void runCommand(async () => {
              try {
                return { faults: await client.setFaultMode(next, controller.signal) };
              } catch (cause) {
                return { faults: rollback, ...describeFailure(cause) };
              }
            }).then(resolve);
          }, FAULT_WRITE_DEBOUNCE_MS);
        });
      },

      setSettings: async (settings) => {
        set({ settingsError: null });
        // Not optimistic: a refused schedule must never appear as accepted.
        await runCommand(async () => {
          try {
            const applied = await client.updateSettings(settings, controller.signal);
            return { status: applied.status, link: "ready", error: null };
          } catch (cause) {
            const failure = describeFailure(cause);
            return failure.link === "ready"
              ? { settingsError: failure.error }
              : { ...failure, settingsError: null };
          }
        });
      },

      reset: () => {
        generation += 1;
        inFlight = false;
        cancelPendingFaultWrite();
        confirmedFaults = null;
        controller.abort();
        controller = new AbortController();
        set({ ...EMPTY });
      },
    };
  });
}

export const useLiveStore = createLiveStore();
