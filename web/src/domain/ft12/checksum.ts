/**
 * Checksum modes, mirroring `internal/protocol/checksum` on the Go side.
 *
 * Both implementations are pinned to the same vectors:
 * `sum8([0x00, 0x01, 0x01]) === 0x02` and `crc16("123456789") === 0x4B37`.
 */

export const CHECKSUM_MODES = ["sum", "crc16"] as const;

export type ChecksumMode = (typeof CHECKSUM_MODES)[number];

const BYTE_MASK = 0xff;
const WORD_MASK = 0xffff;
const BITS_PER_BYTE = 8;

/** CRC-16/Modbus: reflected polynomial and initial register value. */
const CRC16_POLYNOMIAL = 0xa001;
const CRC16_INITIAL = 0xffff;

const CHECKSUM_LENGTH: Record<ChecksumMode, number> = { sum: 1, crc16: 2 };

export function isChecksumMode(value: string): value is ChecksumMode {
  return (CHECKSUM_MODES as readonly string[]).includes(value);
}

/** Bytes the checksum occupies on the wire. */
export function checksumLength(mode: ChecksumMode): number {
  return CHECKSUM_LENGTH[mode];
}

/** Additive checksum modulo 256. */
export function sum8(data: readonly number[]): number {
  let total = 0;
  for (const byte of data) total = (total + byte) & BYTE_MASK;
  return total;
}

/** CRC-16/Modbus in its table-free bitwise form. */
export function crc16(data: readonly number[]): number {
  let crc = CRC16_INITIAL;
  for (const byte of data) {
    crc ^= byte & BYTE_MASK;
    for (let bit = 0; bit < BITS_PER_BYTE; bit += 1) {
      crc = crc & 1 ? (crc >> 1) ^ CRC16_POLYNOMIAL : crc >> 1;
    }
  }
  return crc & WORD_MASK;
}

/** Checksum bytes in wire order; CRC-16 goes out little-endian. */
export function computeChecksum(mode: ChecksumMode, payload: readonly number[]): number[] {
  if (mode === "sum") return [sum8(payload)];
  const value = crc16(payload);
  return [value & BYTE_MASK, (value >> BITS_PER_BYTE) & BYTE_MASK];
}

export function checksumMatches(
  mode: ChecksumMode,
  payload: readonly number[],
  actual: readonly number[],
): boolean {
  const expected = computeChecksum(mode, payload);
  return (
    expected.length === actual.length && expected.every((byte, index) => byte === actual[index])
  );
}
