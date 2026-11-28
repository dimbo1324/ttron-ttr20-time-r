import { describe, expect, it } from "vitest";
import type { LogEvent } from "@/domain/events";
import { pollTicks } from "@/domain/events";
import { decodeFrame, parseHex } from "@/domain/ft12";
import { buildFrame, SAMPLE_KEYS, sampleFrame } from "./analyzer/samples";
import {
  criticalsFor,
  INTERVAL_OPTIONS,
  offsetsFor,
  timeoutsFor,
  warningsFor,
} from "./gateway/options";
import { filterEvents, pairExchanges } from "./monitor/eventFilter";

function event(
  id: number,
  direction: LogEvent["direction"],
  patch: Partial<LogEvent> = {},
): LogEvent {
  return {
    id,
    at: id,
    direction,
    source: "gateway",
    command: "read-time",
    bytes: [],
    cycle: id,
    attempt: 0,
    ...patch,
  };
}

describe("monitor filtering", () => {
  const events = [
    event(1, "tx", { bytes: [0x68, 0x03] }),
    event(2, "rx", { bytes: [0x68, 0xab] }),
    event(3, "err", { errorCode: "timeout" }),
    event(4, "sys", { command: "connect" }),
  ];

  it("filters by direction and by text, case-insensitively", () => {
    expect(filterEvents(events, { direction: "err", query: "" }).map((e) => e.id)).toEqual([3]);
    expect(filterEvents(events, { direction: "all", query: "AB" }).map((e) => e.id)).toEqual([2]);
    expect(filterEvents(events, { direction: "all", query: "timeout" }).map((e) => e.id)).toEqual([
      3,
    ]);
    expect(filterEvents(events, { direction: "all", query: "  " })).toHaveLength(4);
    expect(filterEvents(events, { direction: "tx", query: "connect" })).toEqual([]);
  });

  it("pairs each request with its answer or error", () => {
    const pairs = pairExchanges([...events, event(5, "tx"), event(6, "tx"), event(7, "rx")], 10);
    expect(pairs.map((pair) => [pair.request.id, pair.reply?.id ?? null])).toEqual([
      [1, 2],
      [5, null],
      [6, 7],
    ]);
    expect(pairExchanges(events, 1)).toHaveLength(1);
  });

  it("separates schedule ticks from retries", () => {
    const log = [
      event(1, "tx"),
      event(2, "tx", { attempt: 1 }),
      event(3, "tx", { command: "read-identity" }),
    ];
    expect(pollTicks(log, true)).toEqual([1]);
    expect(pollTicks(log, false)).toEqual([1, 2]);
  });
});

describe("gateway options", () => {
  it("offers only values that keep the configuration legal", () => {
    expect(offsetsFor(1000)).toEqual([0, 500]);
    expect(timeoutsFor(1000).every((value) => value < 1000)).toBe(true);
    expect(criticalsFor(5000).every((value) => value > 5000)).toBe(true);
    expect(warningsFor(2000).every((value) => value < 2000)).toBe(true);
    expect([...INTERVAL_OPTIONS]).toEqual([...INTERVAL_OPTIONS].sort((a, b) => a - b));
  });
});

describe("analyzer samples", () => {
  it.each(["sum", "crc16"] as const)("produces decodable samples in %s mode", (mode) => {
    for (const key of SAMPLE_KEYS) {
      const decoded = decodeFrame(parseHex(sampleFrame(key, mode)).bytes, mode);
      expect(decoded.ok).toBe(key !== "sampleBroken");
    }
  });

  it("builds requests and responses", () => {
    expect(buildFrame({ address: 1, commandId: 1, response: false }, "sum")).toBe(
      "68 03 68 00 01 01 02 16",
    );
    expect(buildFrame({ address: 1, commandId: 1, response: true }, "sum")).toBe(
      "68 03 68 80 01 01 82 16",
    );
  });
});
