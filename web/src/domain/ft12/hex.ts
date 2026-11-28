/**
 * Hex <-> bytes for a field a human types into.
 *
 * Lenient about separators (spaces, commas, newlines, `0x` prefixes) because
 * captures get pasted from every tool that ever printed a frame; strict about
 * digits, because a typo there is a different frame rather than formatting.
 */

export interface HexParseResult {
  bytes: number[];
  /** Tokens that were not valid hex digits. */
  invalid: string[];
  /** True when the cleaned input has an odd number of digits. */
  truncated: boolean;
}

const BYTE_MASK = 0xff;
const HEX_RADIX = 16;
const BIN_RADIX = 2;
const DIGITS_PER_BYTE = 2;
const BITS_PER_BYTE = 8;
const PRINTABLE_FIRST = 0x20;
const PRINTABLE_LAST = 0x7e;
const NON_PRINTABLE_GLYPH = "·";

const HEX_DIGITS = /^[0-9a-fA-F]+$/;
const HEX_PREFIX = /0[xX]/g;
const SEPARATORS = /[\s,;:_-]+/;

export function parseHex(input: string): HexParseResult {
  const tokens = input
    .replace(HEX_PREFIX, " ")
    .split(SEPARATORS)
    .filter((token) => token.length > 0);

  const invalid: string[] = [];
  let digits = "";
  for (const token of tokens) {
    if (HEX_DIGITS.test(token)) digits += token;
    else invalid.push(token);
  }

  const bytes: number[] = [];
  for (let index = 0; index + 1 < digits.length; index += DIGITS_PER_BYTE) {
    bytes.push(Number.parseInt(digits.slice(index, index + DIGITS_PER_BYTE), HEX_RADIX));
  }

  return { bytes, invalid, truncated: digits.length % DIGITS_PER_BYTE === 1 };
}

export function toHex(byte: number, width = DIGITS_PER_BYTE): string {
  return byte.toString(HEX_RADIX).toUpperCase().padStart(width, "0");
}

export function formatHex(bytes: readonly number[]): string {
  return bytes.map((byte) => toHex(byte)).join(" ");
}

export function formatBinary(byte: number): string {
  return (byte & BYTE_MASK).toString(BIN_RADIX).padStart(BITS_PER_BYTE, "0");
}

/** Printable ASCII for the byte grid; everything else is a middle dot. */
export function asciiGlyph(byte: number): string {
  return byte >= PRINTABLE_FIRST && byte <= PRINTABLE_LAST
    ? String.fromCharCode(byte)
    : NON_PRINTABLE_GLYPH;
}

export function asciiBytes(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0) & BYTE_MASK);
}

export function bytesToAscii(bytes: readonly number[]): string {
  return bytes.map((byte) => String.fromCharCode(byte)).join("");
}

export function toByte(value: number): number {
  return value & BYTE_MASK;
}
