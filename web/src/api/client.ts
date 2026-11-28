import type { z } from "zod";
import {
  type ApiEmulatorStatus,
  type ApiEvent,
  type ApiFaultMode,
  type ApiFleet,
  type ApiGatewaySettings,
  type ApiGatewayStatus,
  type ApiHistory,
  emulatorStatusSchema,
  eventsSchema,
  faultModeSchema,
  fleetSchema,
  gatewayCommandSchema,
  gatewayStatusSchema,
  historySchema,
  setFaultModeSchema,
  updateSettingsSchema,
} from "./schema";

/**
 * Client for the Go HTTP API. Requests go to `/upstream/...` on this origin;
 * Vite (dev) or nginx (container) forwards them to ft12-api, so the browser
 * only ever knows one origin and CORS never enters the picture.
 */
export const API_BASE = "/upstream/api/v1";

/** Code used when a failure carried no error envelope. */
export const NO_ANSWER = "NO_ANSWER";
export const BAD_SHAPE = "BAD_SHAPE";

const HTTP_SERVER_ERROR = 500;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }

  /**
   * True when ft12-api itself could not be reached. The proxy answers a dead
   * upstream with a bare 5xx and no envelope; the API's own failures always
   * carry `{error:{code,message}}`, which is what tells the two apart.
   */
  get offline(): boolean {
    return this.status === 0 || (this.code === NO_ANSWER && this.status >= HTTP_SERVER_ERROR);
  }
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string };
}

export type Fetcher = typeof fetch;

async function request<S extends z.ZodType>(
  fetcher: Fetcher,
  path: string,
  schema: S,
  init?: RequestInit,
): Promise<z.output<S>> {
  let response: Response;
  try {
    response = await fetcher(`${API_BASE}${path}`, {
      cache: "no-store",
      ...init,
      headers: { Accept: "application/json", ...init?.headers },
    });
  } catch (cause) {
    throw new ApiError(cause instanceof Error ? cause.message : "network error", 0, NO_ANSWER);
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const envelope = body as ErrorEnvelope | null;
    throw new ApiError(
      envelope?.error?.message ?? `HTTP ${response.status}`,
      response.status,
      envelope?.error?.code ?? NO_ANSWER,
    );
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "unexpected response";
    throw new ApiError(message, response.status, BAD_SHAPE);
  }
  return parsed.data;
}

function put(payload: unknown, signal?: AbortSignal): RequestInit {
  return {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  };
}

export interface ApiClient {
  gatewayStatus(signal?: AbortSignal): Promise<ApiGatewayStatus>;
  gatewayFleet(signal?: AbortSignal): Promise<ApiFleet>;
  gatewayHistory(signal?: AbortSignal): Promise<ApiHistory>;
  gatewayEvents(limit: number, signal?: AbortSignal): Promise<ApiEvent[]>;
  startPolling(signal?: AbortSignal): Promise<ApiGatewayStatus>;
  stopPolling(signal?: AbortSignal): Promise<ApiGatewayStatus>;
  emulatorStatus(signal?: AbortSignal): Promise<ApiEmulatorStatus>;
  faultMode(signal?: AbortSignal): Promise<ApiFaultMode>;
  setFaultMode(fault: ApiFaultMode, signal?: AbortSignal): Promise<ApiFaultMode>;
  updateSettings(
    settings: ApiGatewaySettings,
    signal?: AbortSignal,
  ): Promise<{ settings: ApiGatewaySettings; status: ApiGatewayStatus }>;
}

/** The fetcher is resolved per call so tests can stub the global after import. */
export function createApiClient(fetcher?: Fetcher): ApiClient {
  const call = <S extends z.ZodType>(path: string, schema: S, init?: RequestInit) =>
    request(fetcher ?? globalThis.fetch.bind(globalThis), path, schema, init);

  return {
    gatewayStatus: (signal) => call("/gateway/status", gatewayStatusSchema, { signal }),
    gatewayFleet: (signal) => call("/gateway/fleet", fleetSchema, { signal }),
    gatewayHistory: (signal) => call("/gateway/history", historySchema, { signal }),
    gatewayEvents: (limit, signal) =>
      call(`/gateway/events?limit=${encodeURIComponent(limit)}`, eventsSchema, { signal }).then(
        (body) => body.events,
      ),
    startPolling: (signal) =>
      call("/gateway/start", gatewayCommandSchema, { method: "POST", signal }).then(
        (body) => body.status,
      ),
    stopPolling: (signal) =>
      call("/gateway/stop", gatewayCommandSchema, { method: "POST", signal }).then(
        (body) => body.status,
      ),
    emulatorStatus: (signal) => call("/emulator/status", emulatorStatusSchema, { signal }),
    faultMode: (signal) => call("/emulator/fault-mode", faultModeSchema, { signal }),
    setFaultMode: (fault, signal) =>
      call("/emulator/fault-mode", setFaultModeSchema, put(fault, signal)).then(
        (body) => body.faultMode,
      ),
    updateSettings: (settings, signal) =>
      call("/gateway/settings", updateSettingsSchema, put(settings, signal)),
  };
}

export const api = createApiClient();
