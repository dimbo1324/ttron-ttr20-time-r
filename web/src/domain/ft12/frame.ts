import { type ChecksumMode, checksumLength, checksumMatches, computeChecksum } from "./checksum";
import { toByte } from "./hex";

/**
 * FT1.2-like variable-length frame, mirroring `internal/protocol/frame`:
 *
 *   0x68 | LEN | 0x68 | CONTROL | ADDRESS | DATA... | CHECKSUM | 0x16
 *
 * LEN counts CONTROL + ADDRESS + DATA; the checksum covers the same span.
 */

export const START_BYTE = 0x68;
export const END_BYTE = 0x16;

/** Start, length and the repeated start byte. */
export const HEADER_LENGTH = 3;
const END_LENGTH = 1;
const CONTROL_OFFSET = 3;
const ADDRESS_OFFSET = 4;
const DATA_OFFSET = 5;
const LENGTH_OFFSET = 1;
const REPEAT_OFFSET = 2;

/** CONTROL and ADDRESS are always present. */
export const MIN_PAYLOAD_LENGTH = 2;
const MAX_PAYLOAD_LENGTH = 0xff;
const MAX_CHECKSUM_LENGTH = 2;

/** Header + control + address + one checksum byte + end byte. */
export const MIN_FRAME_LENGTH = HEADER_LENGTH + MIN_PAYLOAD_LENGTH + 1 + END_LENGTH;

/** LEN is one byte, so the format cannot express anything longer. */
export const MAX_FRAME_LENGTH =
  HEADER_LENGTH + MAX_PAYLOAD_LENGTH + MAX_CHECKSUM_LENGTH + END_LENGTH;

export interface Ft12Frame {
  control: number;
  address: number;
  data: number[];
  raw: number[];
}

export type FieldKind =
  | "start"
  | "length"
  | "startRepeat"
  | "control"
  | "address"
  | "data"
  | "checksum"
  | "end"
  | "trailing";

export interface FrameField {
  kind: FieldKind;
  offset: number;
  bytes: number[];
}

export type FrameErrorCode =
  | "tooShort"
  | "invalidStart"
  | "invalidStartRepeat"
  | "invalidLength"
  | "invalidChecksum"
  | "invalidEnd";

export interface FrameIssue {
  code: FrameErrorCode;
  offset?: number;
  expected?: number[];
  actual?: number[];
}

export interface DecodedFrame {
  ok: boolean;
  mode: ChecksumMode;
  fields: FrameField[];
  issues: FrameIssue[];
  frame?: Ft12Frame;
  expectedChecksum: number[];
  consumed: number;
}

export function payloadBytes(control: number, address: number, data: readonly number[]): number[] {
  return [toByte(control), toByte(address), ...data.map(toByte)];
}

export function encodeFrame(
  control: number,
  address: number,
  data: readonly number[],
  mode: ChecksumMode,
): number[] {
  const payload = payloadBytes(control, address, data);
  return [
    START_BYTE,
    toByte(payload.length),
    START_BYTE,
    ...payload,
    ...computeChecksum(mode, payload),
    END_BYTE,
  ];
}

/** Total wire length of a frame whose LEN byte is `payloadLength`. */
export function frameLength(payloadLength: number, mode: ChecksumMode): number {
  return HEADER_LENGTH + payloadLength + checksumLength(mode) + END_LENGTH;
}

function failure(
  mode: ChecksumMode,
  fields: FrameField[],
  issues: FrameIssue[],
  expectedChecksum: number[] = [],
): DecodedFrame {
  return { ok: false, mode, fields, issues, expectedChecksum, consumed: 0 };
}

function byteAt(raw: readonly number[], offset: number): number {
  return raw[offset] ?? 0;
}

function checkMarker(
  raw: readonly number[],
  offset: number,
  expected: number,
  code: FrameErrorCode,
  issues: FrameIssue[],
): void {
  const actual = byteAt(raw, offset);
  if (actual !== expected) issues.push({ code, offset, expected: [expected], actual: [actual] });
}

/**
 * Decodes one frame from the start of `raw`.
 *
 * Never throws: every failure comes back as an issue plus whatever field map
 * could still be derived, so the analyzer can point at the broken byte.
 */
export function decodeFrame(raw: readonly number[], mode: ChecksumMode): DecodedFrame {
  const issues: FrameIssue[] = [];
  const fields: FrameField[] = [];

  if (raw.length < MIN_FRAME_LENGTH) {
    return failure(mode, fields, [{ code: "tooShort", actual: [...raw] }]);
  }

  const payloadLength = byteAt(raw, LENGTH_OFFSET);
  checkMarker(raw, 0, START_BYTE, "invalidStart", issues);
  checkMarker(raw, REPEAT_OFFSET, START_BYTE, "invalidStartRepeat", issues);
  fields.push(
    { kind: "start", offset: 0, bytes: [byteAt(raw, 0)] },
    { kind: "length", offset: LENGTH_OFFSET, bytes: [payloadLength] },
    { kind: "startRepeat", offset: REPEAT_OFFSET, bytes: [byteAt(raw, REPEAT_OFFSET)] },
  );

  if (payloadLength < MIN_PAYLOAD_LENGTH) {
    issues.push({ code: "invalidLength", offset: LENGTH_OFFSET, actual: [payloadLength] });
    return failure(mode, fields, issues);
  }

  const total = frameLength(payloadLength, mode);
  if (raw.length < total) {
    issues.push({ code: "tooShort", actual: [...raw] });
    return failure(mode, fields, issues);
  }

  const control = byteAt(raw, CONTROL_OFFSET);
  const address = byteAt(raw, ADDRESS_OFFSET);
  const payloadEnd = HEADER_LENGTH + payloadLength;
  const data = raw.slice(DATA_OFFSET, payloadEnd);
  fields.push(
    { kind: "control", offset: CONTROL_OFFSET, bytes: [control] },
    { kind: "address", offset: ADDRESS_OFFSET, bytes: [address] },
  );
  if (data.length > 0) fields.push({ kind: "data", offset: DATA_OFFSET, bytes: [...data] });

  const sumLength = checksumLength(mode);
  const checksum = raw.slice(payloadEnd, payloadEnd + sumLength);
  const payload = raw.slice(HEADER_LENGTH, payloadEnd);
  const expectedChecksum = computeChecksum(mode, payload);
  fields.push({ kind: "checksum", offset: payloadEnd, bytes: [...checksum] });
  if (!checksumMatches(mode, payload, checksum)) {
    issues.push({
      code: "invalidChecksum",
      offset: payloadEnd,
      expected: expectedChecksum,
      actual: [...checksum],
    });
  }

  const endOffset = payloadEnd + sumLength;
  fields.push({ kind: "end", offset: endOffset, bytes: [byteAt(raw, endOffset)] });
  checkMarker(raw, endOffset, END_BYTE, "invalidEnd", issues);

  if (raw.length > total) {
    fields.push({ kind: "trailing", offset: total, bytes: raw.slice(total) });
  }

  const ok = issues.length === 0;
  return {
    ok,
    mode,
    fields,
    issues,
    frame: ok ? { control, address, data: [...data], raw: raw.slice(0, total) } : undefined,
    expectedChecksum,
    consumed: total,
  };
}

export interface ScanResult {
  frames: DecodedFrame[];
  rest: number[];
}

/**
 * Extracts every complete frame from a byte stream the way the Go
 * `StreamParser` does: noise before a start byte is dropped, a partial tail is
 * kept for the next chunk, and a bad frame costs one byte of resync.
 */
export function scanFrames(raw: readonly number[], mode: ChecksumMode): ScanResult {
  const frames: DecodedFrame[] = [];
  let buffer = [...raw];

  while (buffer.length > 0) {
    const start = buffer.indexOf(START_BYTE);
    if (start < 0) return { frames, rest: [] };
    if (start > 0) buffer = buffer.slice(start);
    if (buffer.length < MIN_FRAME_LENGTH) break;

    const decoded = decodeFrame(buffer, mode);
    if (decoded.ok) {
      frames.push(decoded);
      buffer = buffer.slice(decoded.consumed);
      continue;
    }
    if (decoded.issues.some((issue) => issue.code === "tooShort")) break;

    frames.push(decoded);
    buffer = buffer.slice(1);
  }

  return { frames, rest: buffer };
}
