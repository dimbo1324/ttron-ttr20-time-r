import type { EventDirection } from "@/domain/events";
import type { ClockState, HealthState } from "@/domain/monitoring";

/**
 * State colouring in one place. `Record<State, Tone>` makes a new state a
 * compile error until it has a tone, so nothing reaches the screen uncoloured.
 */
export type Tone = "neutral" | "ok" | "warn" | "bad" | "accent";

export const CLOCK_TONE: Record<ClockState, Tone> = {
  unknown: "neutral",
  ok: "ok",
  warn: "warn",
  critical: "bad",
};

export const HEALTH_TONE: Record<HealthState, Tone> = {
  unknown: "neutral",
  online: "ok",
  degraded: "warn",
  offline: "bad",
};

export const TONE_TEXT: Record<Tone, string> = {
  neutral: "text-ink-mute",
  ok: "text-ok",
  warn: "text-warn",
  bad: "text-bad",
  accent: "text-accent",
};

export const TONE_DOT: Record<Tone, string> = {
  neutral: "bg-ink-mute",
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-bad",
  accent: "bg-accent",
};

export const DIRECTION_TEXT: Record<EventDirection, string> = {
  tx: "text-tx",
  rx: "text-rx",
  err: "text-err",
  sys: "text-sys",
};

export const DIRECTION_FILL: Record<EventDirection, string> = {
  tx: "var(--c-tx)",
  rx: "var(--c-rx)",
  err: "var(--c-err)",
  sys: "var(--c-sys)",
};
