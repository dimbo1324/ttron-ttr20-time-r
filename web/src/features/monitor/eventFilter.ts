import { type EventDirection, type LogEvent, matchesQuery } from "@/domain/events";
import { formatHex } from "@/domain/ft12";

export type DirectionFilter = EventDirection | "all";

export const DIRECTION_FILTERS: readonly DirectionFilter[] = ["all", "tx", "rx", "err", "sys"];

export interface EventFilter {
  direction: DirectionFilter;
  query: string;
}

export function filterEvents(events: readonly LogEvent[], filter: EventFilter): LogEvent[] {
  return events.filter(
    (event) =>
      (filter.direction === "all" || event.direction === filter.direction) &&
      matchesQuery(event, formatHex(event.bytes), filter.query),
  );
}

export interface Exchange {
  cycle: number;
  request: LogEvent;
  reply: LogEvent | null;
}

/**
 * Pairs every request with the row that answered it (an RX or an ERR), newest
 * last. The live log has no cycle numbers, so pairing is by adjacency.
 */
export function pairExchanges(events: readonly LogEvent[], limit: number): Exchange[] {
  const exchanges: Exchange[] = [];
  let pending: LogEvent | null = null;
  for (const event of events) {
    if (event.direction === "tx") {
      if (pending) exchanges.push({ cycle: pending.cycle, request: pending, reply: null });
      pending = event;
    } else if (pending && (event.direction === "rx" || event.direction === "err")) {
      exchanges.push({ cycle: pending.cycle, request: pending, reply: event });
      pending = null;
    }
  }
  if (pending) exchanges.push({ cycle: pending.cycle, request: pending, reply: null });
  return exchanges.slice(-limit);
}
