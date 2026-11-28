import { describe, expect, it } from "vitest";
import {
  asciiBytes,
  asciiGlyph,
  buildReadIdentityResponse,
  buildReadTimeResponse,
  buildRequest,
  checksumLength,
  checksumMatches,
  commandById,
  commandName,
  computeChecksum,
  crc16,
  decodeFrame,
  encodeFrame,
  formatBinary,
  formatDeviceTime,
  formatHex,
  frameLength,
  isChecksumMode,
  isResponseControl,
  MAX_FRAME_LENGTH,
  MIN_FRAME_LENGTH,
  parseHex,
  parseIdentity,
  parsePayload,
  READ_IDENTITY,
  READ_TIME,
  REQUEST_CONTROL,
  RESPONSE_CONTROL,
  scanFrames,
  sum8,
  toHex,
} from "./index";

/** The canonical read-time request in sum mode, shared with the Go tests. */
const READ_TIME_SUM = [0x68, 0x03, 0x68, 0x00, 0x01, 0x01, 0x02, 0x16];

describe("hex", () => {
  it("parses any separator and a 0x prefix", () => {
    expect(parseHex("0x68, 03;68\n00:01_01-02 16")).toEqual({
      bytes: READ_TIME_SUM,
      invalid: [],
      truncated: false,
    });
  });

  it("reports invalid tokens without guessing", () => {
    const result = parseHex("68 zz 03 g1");
    expect(result.bytes).toEqual([0x68, 0x03]);
    expect(result.invalid).toEqual(["zz", "g1"]);
  });

  it("drops a trailing half byte and says so", () => {
    expect(parseHex("68 0")).toEqual({ bytes: [0x68], invalid: [], truncated: true });
  });

  it("returns nothing for empty input", () => {
    expect(parseHex("   ")).toEqual({ bytes: [], invalid: [], truncated: false });
  });

  it("formats bytes, binary and glyphs", () => {
    expect(formatHex([0x0a, 0xff])).toBe("0A FF");
    expect(toHex(0x1f, 4)).toBe("001F");
    expect(formatBinary(0x05)).toBe("00000101");
    expect(formatBinary(0x1ff)).toBe("11111111");
    expect(asciiGlyph(0x41)).toBe("A");
    expect(asciiGlyph(0x00)).toBe("·");
    expect(asciiGlyph(0x7f)).toBe("·");
    expect(asciiBytes("OK")).toEqual([0x4f, 0x4b]);
  });
});

describe("checksum", () => {
  it("matches the vectors pinned on the Go side", () => {
    expect(sum8([0x00, 0x01, 0x01])).toBe(0x02);
    expect(crc16(asciiBytes("123456789"))).toBe(0x4b37);
  });

  it("wraps the sum modulo 256", () => {
    expect(sum8([0xff, 0x02])).toBe(0x01);
  });

  it("sends CRC-16 little-endian", () => {
    expect(computeChecksum("crc16", asciiBytes("123456789"))).toEqual([0x37, 0x4b]);
    expect(checksumLength("crc16")).toBe(2);
    expect(checksumLength("sum")).toBe(1);
  });

  it("compares length as well as value", () => {
    expect(checksumMatches("sum", [0x01], [0x01])).toBe(true);
    expect(checksumMatches("sum", [0x01], [0x01, 0x00])).toBe(false);
    expect(checksumMatches("crc16", [0x01], [0x00, 0x00])).toBe(false);
  });

  it("recognises only the two modes", () => {
    expect(isChecksumMode("sum")).toBe(true);
    expect(isChecksumMode("crc16")).toBe(true);
    expect(isChecksumMode("crc32")).toBe(false);
  });
});

describe("frame encoding", () => {
  it("encodes the canonical read-time request", () => {
    expect(encodeFrame(REQUEST_CONTROL, 0x01, buildRequest(READ_TIME), "sum")).toEqual(
      READ_TIME_SUM,
    );
  });

  it("is one byte longer in crc16 mode", () => {
    const frame = encodeFrame(REQUEST_CONTROL, 0x01, buildRequest(READ_TIME), "crc16");
    expect(frame).toHaveLength(READ_TIME_SUM.length + 1);
    expect(frameLength(3, "crc16")).toBe(frame.length);
  });

  it("masks every field to a byte", () => {
    expect(encodeFrame(0x100, 0x1ff, [0x2ab], "sum").slice(3, 6)).toEqual([0x00, 0xff, 0xab]);
  });

  it("states the structural bounds", () => {
    expect(MIN_FRAME_LENGTH).toBe(7);
    expect(MAX_FRAME_LENGTH).toBe(261);
  });
});

describe("frame decoding", () => {
  it.each(["sum", "crc16"] as const)("round-trips a frame in %s mode", (mode) => {
    const raw = encodeFrame(RESPONSE_CONTROL, 0x07, [0x01, 0x41, 0x42], mode);
    const decoded = decodeFrame(raw, mode);
    expect(decoded.ok).toBe(true);
    expect(decoded.consumed).toBe(raw.length);
    expect(decoded.frame).toEqual({ control: 0x80, address: 0x07, data: [0x01, 0x41, 0x42], raw });
    expect(decoded.fields.map((field) => field.kind)).toEqual([
      "start",
      "length",
      "startRepeat",
      "control",
      "address",
      "data",
      "checksum",
      "end",
    ]);
  });

  it("omits the data field for an empty payload", () => {
    const decoded = decodeFrame(encodeFrame(0, 1, [], "sum"), "sum");
    expect(decoded.ok).toBe(true);
    expect(decoded.fields.some((field) => field.kind === "data")).toBe(false);
  });

  it("refuses a frame below the minimum length", () => {
    const decoded = decodeFrame([0x68, 0x02, 0x68], "sum");
    expect(decoded.ok).toBe(false);
    expect(decoded.issues).toEqual([{ code: "tooShort", actual: [0x68, 0x02, 0x68] }]);
    expect(decoded.consumed).toBe(0);
  });

  it("points at a wrong checksum and says what it should be", () => {
    const raw = [...READ_TIME_SUM];
    raw[6] = 0x03;
    const decoded = decodeFrame(raw, "sum");
    expect(decoded.ok).toBe(false);
    expect(decoded.frame).toBeUndefined();
    expect(decoded.issues).toEqual([
      { code: "invalidChecksum", offset: 6, expected: [0x02], actual: [0x03] },
    ]);
    expect(decoded.expectedChecksum).toEqual([0x02]);
  });

  it("collects every marker problem at once", () => {
    const raw = [0x10, 0x03, 0x11, 0x00, 0x01, 0x01, 0x02, 0x17];
    const codes = decodeFrame(raw, "sum").issues.map((issue) => issue.code);
    expect(codes).toEqual(["invalidStart", "invalidStartRepeat", "invalidEnd"]);
  });

  it("rejects a length that cannot hold control and address", () => {
    const decoded = decodeFrame([0x68, 0x01, 0x68, 0x00, 0x01, 0x01, 0x16], "sum");
    expect(decoded.issues.at(-1)).toEqual({ code: "invalidLength", offset: 1, actual: [0x01] });
  });

  it("reports a frame cut short by its own length byte", () => {
    const decoded = decodeFrame([0x68, 0x09, 0x68, 0x00, 0x01, 0x01, 0x02, 0x16], "sum");
    expect(decoded.issues.map((issue) => issue.code)).toEqual(["tooShort"]);
  });

  it("marks bytes after the end as trailing", () => {
    const decoded = decodeFrame([...READ_TIME_SUM, 0xaa, 0xbb], "sum");
    expect(decoded.ok).toBe(true);
    expect(decoded.fields.at(-1)).toEqual({ kind: "trailing", offset: 8, bytes: [0xaa, 0xbb] });
  });

  it("reads a sum frame as broken in crc16 mode", () => {
    expect(decodeFrame(READ_TIME_SUM, "crc16").ok).toBe(false);
  });
});

describe("stream scanning", () => {
  it("drops noise, extracts frames and keeps a partial tail", () => {
    const tail = READ_TIME_SUM.slice(0, 4);
    const result = scanFrames(
      [0x00, 0xff, ...READ_TIME_SUM, 0x13, ...READ_TIME_SUM, ...tail],
      "sum",
    );
    expect(result.frames.filter((frame) => frame.ok)).toHaveLength(2);
    expect(result.rest).toEqual(tail);
  });

  it("resynchronises one byte past a bad frame", () => {
    const broken = [...READ_TIME_SUM];
    broken[6] = 0x00;
    const result = scanFrames([...broken, ...READ_TIME_SUM], "sum");
    expect(result.frames[0]?.ok).toBe(false);
    expect(result.frames.at(-1)?.ok).toBe(true);
    expect(result.rest).toEqual([]);
  });

  it("returns nothing for a stream with no start byte", () => {
    expect(scanFrames([0x01, 0x02, 0x03], "sum")).toEqual({ frames: [], rest: [] });
  });
});

describe("commands", () => {
  const at = new Date(2026, 8, 2, 22, 41, 15);

  it("knows its registry", () => {
    expect(commandById(READ_TIME)?.key).toBe("readTime");
    expect(commandName(READ_IDENTITY)).toBe("read-identity");
    expect(commandName(0x7f)).toBe("unknown-0x7F");
    expect(isResponseControl(RESPONSE_CONTROL)).toBe(true);
    expect(isResponseControl(REQUEST_CONTROL)).toBe(false);
  });

  it("formats device time as naive local wall clock", () => {
    expect(formatDeviceTime(at)).toBe("2026-09-02 22:41:15");
  });

  it("parses requests by direction alone", () => {
    expect(parsePayload([READ_TIME], false).kind).toBe("readTimeRequest");
    expect(parsePayload([READ_IDENTITY], false).kind).toBe("readIdentityRequest");
  });

  it("parses a read-time answer", () => {
    expect(parsePayload(buildReadTimeResponse(at), true)).toEqual({
      kind: "readTimeResponse",
      commandId: READ_TIME,
      commandName: "read-time",
      value: "2026-09-02 22:41:15",
      error: undefined,
    });
  });

  it("tells a wrong length from a malformed timestamp", () => {
    expect(parsePayload([READ_TIME, ...asciiBytes("2026-09-02")], true).error).toBe(
      "invalidLengthPayload",
    );
    expect(parsePayload([READ_TIME, ...asciiBytes("2026-09-02T22:41:15")], true).error).toBe(
      "invalidTimestamp",
    );
  });

  it("parses an identity answer into fields", () => {
    const payload = parsePayload(
      buildReadIdentityResponse({ model: "TTR20", serial: "SN-1", firmware: "1.0" }),
      true,
    );
    expect(payload.identity).toEqual({ model: "TTR20", serial: "SN-1", firmware: "1.0" });
    expect(payload.error).toBeUndefined();
  });

  it("rejects an identity with a missing part", () => {
    expect(parsePayload([READ_IDENTITY, ...asciiBytes("TTR20||1.0")], true).error).toBe(
      "invalidIdentity",
    );
    expect(parseIdentity("a|b")).toBeNull();
    expect(parseIdentity("a|b|c|d")).toBeNull();
  });

  it("recognises a generic acknowledgement and unknown commands", () => {
    expect(parsePayload([0x09, ...asciiBytes("OK")], true).kind).toBe("ack");
    expect(parsePayload([0x09, ...asciiBytes("??")], true)).toMatchObject({
      kind: "unknown",
      value: "??",
    });
    expect(parsePayload([0x09], false).value).toBeUndefined();
  });

  it("flags an empty payload", () => {
    expect(parsePayload([], true)).toEqual({
      kind: "unknown",
      commandName: "—",
      error: "emptyPayload",
    });
  });
});
