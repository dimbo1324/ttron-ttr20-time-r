/**
 * One row of the exchange log, produced by both the bench engine and the live
 * gateway history, so a single monitor renders either.
 */

export type EventDirection = "tx" | "rx" | "err" | "sys";

/** Faults the console can name in every locale. */
export type EventErrorCode = "invalidChecksum" | "noResponse" | "timeout" | "connectionClosed";

/** System notes the console can name in every locale. */
export type EventNote =
  | "pollingStarted"
  | "pollingStopped"
  | "deviceStateChanged"
  | "clockStateChanged"
  | "reconnected";

export interface LogEvent {
  id: number;
  /** Wall clock, ms since epoch. */
  at: number;
  direction: EventDirection;
  source: "gateway" | "device";
  command: string;
  bytes: number[];
  note?: EventNote;
  noteArgs?: { from: string; to: string };
  errorCode?: EventErrorCode;
  /** Free text from the source, for faults the console has no name for. */
  detail?: string;
  /** Poll cycle; 0 when the source does not record it. */
  cycle: number;
  /** Retry attempt inside the cycle; 0 when unknown. */
  attempt: number;
  latencyMs?: number;
}

export const READ_TIME_COMMAND = "read-time";

/** Request instants that opened a poll: the schedule as observed on the wire. */
export function pollTicks(events: readonly LogEvent[], firstAttemptOnly: boolean): number[] {
  return events
    .filter(
      (event) =>
        event.direction === "tx" &&
        event.command === READ_TIME_COMMAND &&
        (!firstAttemptOnly || event.attempt === 0),
    )
    .map((event) => event.at);
}

/** Case-insensitive match against command, hex bytes, detail and direction. */
export function matchesQuery(event: LogEvent, hex: string, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;
  return [event.command, hex, event.detail ?? "", event.direction, event.errorCode ?? ""].some(
    (field) => field.toLowerCase().includes(needle),
  );
}
