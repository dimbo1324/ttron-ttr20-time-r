import { z } from "zod";

/**
 * Shapes the Go HTTP API returns, as parsers. The data crosses a process
 * boundary from a binary that may be older than this page, so every response
 * is parsed: missing numbers default to zero, while a structurally wrong
 * shape fails loudly at the boundary.
 */

const ms = z.number().default(0);
const count = z.number().int().nonnegative().default(0);
const ratio = z.number().min(0).max(1).default(0);
const text = z.string().default("");
const flag = z.boolean().default(false);
/** RFC 3339 instant; omitted by the API when unset. */
const instant = z.string().optional();

export const scheduleSchema = z.object({
  mode: text,
  intervalMs: ms,
  offsetMs: ms,
  description: text,
  nextPollAt: instant,
});

export const retrySchema = z.object({
  attempts: count,
  delayMs: ms,
  maxDelayMs: ms,
  totalRetries: count,
  exhaustedPolls: count,
});

export const clockSchema = z.object({
  state: z.string().default("unknown"),
  skewMs: ms,
  medianSkewMs: ms,
  minSkewMs: ms,
  maxSkewMs: ms,
  driftPerDayMs: ms,
  driftDetermined: flag,
  driftFit: z.number().default(0),
  samples: count,
  warnThresholdMs: ms,
  criticalThresholdMs: ms,
  roundTripMs: ms,
  updatedAt: instant,
  observedSamples: count,
  rejectedSamples: count,
});

export const deviceHealthSchema = z.object({
  state: z.string().default("unknown"),
  since: instant,
  availability: ratio,
  windowSamples: count,
  consecutiveFailures: count,
  consecutiveSuccesses: count,
  latencyP50Ms: ms,
  latencyP95Ms: ms,
  latencyP99Ms: ms,
  latencyMaxMs: ms,
  latencyMeanMs: ms,
  degradeAfter: count,
  offlineAfter: count,
  recoverAfter: count,
});

export const identitySchema = z.object({
  known: flag,
  supported: flag,
  model: text,
  serial: text,
  firmware: text,
  readAt: instant,
});

export const gatewayStatusSchema = z.object({
  state: z.string().default("unspecified"),
  targetAddr: text,
  checksumMode: z.string().default("unspecified"),
  pollingIntervalMs: ms,
  requestTimeoutMs: ms,
  connectTimeoutMs: ms,
  connected: flag,
  connectionAttempts: count,
  successfulReads: count,
  failedReads: count,
  reconnects: count,
  protocolErrors: count,
  lastRoundTripMs: ms,
  lastSuccessfulReadTime: instant,
  lastDeviceTime: instant,
  lastError: text,
  lastTxTime: instant,
  lastRxTime: instant,
  recentFramesCount: count,
  deviceId: text,
  deviceName: text,
  schedule: scheduleSchema.prefault({}),
  retry: retrySchema.prefault({}),
  clock: clockSchema.prefault({}),
  health: deviceHealthSchema.prefault({}),
  identity: identitySchema.prefault({}),
});

export const fleetSchema = z.object({
  summary: z
    .object({
      devices: count,
      running: count,
      online: count,
      degraded: count,
      offline: count,
      unknown: count,
      clockOk: count,
      clockWarn: count,
      clockCritical: count,
      clockUnknown: count,
      worstClockSkewMs: ms,
      worstClockDeviceId: text,
    })
    .prefault({}),
  devices: z.array(gatewayStatusSchema).default([]),
});

export const historySchema = z.object({
  clockSamples: z.array(z.object({ at: instant, skewMs: ms, roundTripMs: ms })).default([]),
  healthOutcomes: z.array(z.object({ at: instant, success: flag, latencyMs: ms })).default([]),
});

export const eventSchema = z.object({
  id: z.number().default(0),
  timestamp: instant,
  source: text,
  service: text,
  direction: z.string().default("SYSTEM"),
  remoteAddr: text,
  checksumMode: z.string().default("unspecified"),
  rawHex: text,
  command: text,
  error: text,
  message: text,
});

export const eventsSchema = z.object({ events: z.array(eventSchema).default([]) });

export const faultModeSchema = z.object({
  responseDelayMs: ms,
  corruptChecksum: flag,
  corruptChecksumProbability: ratio,
  fragmentResponse: flag,
  fragmentProbability: ratio,
  fragmentDelayMs: ms,
  noResponse: flag,
  closeAfterRequest: flag,
});

export const emulatorStatusSchema = z.object({
  state: z.string().default("unspecified"),
  listenAddr: text,
  checksumMode: z.string().default("unspecified"),
  activeConnections: count,
  totalConnections: count,
  totalRequests: count,
  totalResponses: count,
  protocolErrors: count,
  lastError: text,
  recentFramesCount: count,
  faultMode: faultModeSchema.optional(),
});

/** The one shape this console sends; the gateway validates it as a whole. */
export const gatewaySettingsSchema = z.object({
  scheduleMode: z.string().default("interval"),
  pollIntervalMs: ms,
  pollOffsetMs: ms,
  requestTimeoutMs: ms,
  retryAttempts: count,
  retryDelayMs: ms,
  clockWarnMs: ms,
  clockCriticalMs: ms,
  degradeAfter: count,
  offlineAfter: count,
  recoverAfter: count,
});

export const updateSettingsSchema = z.object({
  settings: gatewaySettingsSchema,
  status: gatewayStatusSchema,
});

export const gatewayCommandSchema = z.object({ status: gatewayStatusSchema });

export const setFaultModeSchema = z.object({
  faultMode: faultModeSchema,
  status: emulatorStatusSchema.optional(),
});

export type ApiGatewayStatus = z.infer<typeof gatewayStatusSchema>;
export type ApiFleet = z.infer<typeof fleetSchema>;
export type ApiHistory = z.infer<typeof historySchema>;
export type ApiEvent = z.infer<typeof eventSchema>;
export type ApiFaultMode = z.infer<typeof faultModeSchema>;
export type ApiEmulatorStatus = z.infer<typeof emulatorStatusSchema>;
export type ApiGatewaySettings = z.infer<typeof gatewaySettingsSchema>;
