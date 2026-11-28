import { type ApiClient, createApiClient } from "@/api/client";
import {
  type ApiFaultMode,
  type ApiGatewayStatus,
  faultModeSchema,
  gatewayStatusSchema,
} from "@/api/schema";

/** A status as the API would send it, with every default filled in. */
export function apiStatus(patch: Record<string, unknown> = {}): ApiGatewayStatus {
  return gatewayStatusSchema.parse({
    state: "running",
    targetAddr: "127.0.0.1:9000",
    checksumMode: "crc16",
    connected: true,
    successfulReads: 10,
    failedReads: 2,
    reconnects: 1,
    protocolErrors: 3,
    connectionAttempts: 4,
    lastSuccessfulReadTime: "2026-01-01T00:00:05Z",
    lastDeviceTime: "2026-01-01T00:00:06Z",
    deviceId: "dev-1",
    deviceName: "Meter 1",
    schedule: {
      mode: "aligned",
      intervalMs: 5000,
      offsetMs: 1000,
      nextPollAt: "2026-01-01T00:00:10Z",
    },
    retry: { attempts: 2, delayMs: 200, totalRetries: 7 },
    clock: {
      state: "warn",
      skewMs: 2500,
      medianSkewMs: 2400,
      minSkewMs: 2000,
      maxSkewMs: 2600,
      driftPerDayMs: 1000,
      driftDetermined: true,
      driftFit: 0.9,
      samples: 12,
      warnThresholdMs: 2000,
      criticalThresholdMs: 30000,
      roundTripMs: 12,
    },
    health: {
      state: "online",
      availability: 0.9,
      windowSamples: 10,
      consecutiveSuccesses: 4,
      latencyP50Ms: 8,
      latencyP95Ms: 20,
      degradeAfter: 3,
      offlineAfter: 10,
      recoverAfter: 2,
    },
    identity: { known: true, supported: true, model: "TTR20", serial: "SN-9", firmware: "2.0" },
    ...patch,
  });
}

export function apiFaults(patch: Partial<ApiFaultMode> = {}): ApiFaultMode {
  return faultModeSchema.parse({ fragmentDelayMs: 40, ...patch });
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export type Route = (url: string, init?: RequestInit) => Response | Promise<Response>;

/** A client whose fetch is answered by `route`; records every call. */
export function fakeClient(route: Route): {
  client: ApiClient;
  calls: { url: string; init?: RequestInit }[];
} {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return route(url, init);
  }) as typeof fetch;
  return { client: createApiClient(fetcher), calls };
}

/** A promise with its resolver exposed, for ordering responses in a test. */
export function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
