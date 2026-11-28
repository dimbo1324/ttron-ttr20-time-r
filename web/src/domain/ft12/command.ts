import { asciiBytes, bytesToAscii, toHex } from "./hex";

/**
 * Command layer, mirroring `internal/protocol/command`. The registry is data,
 * so the analyzer and the reference card render straight from it.
 */

export const RESPONSE_BIT = 0x80;
export const REQUEST_CONTROL = 0x00;
export const RESPONSE_CONTROL = REQUEST_CONTROL | RESPONSE_BIT;

export const READ_TIME = 0x01;
export const READ_IDENTITY = 0x02;

export const READ_TIME_LAYOUT = "YYYY-MM-DD HH:MM:SS";
export const IDENTITY_SEPARATOR = "|";
const IDENTITY_PARTS = 3;
const ACK_BODY = "OK";
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

export type CommandKey = "readTime" | "readIdentity";

export interface CommandDescriptor {
  id: number;
  name: string;
  key: CommandKey;
}

export const COMMANDS: readonly CommandDescriptor[] = [
  { id: READ_TIME, name: "read-time", key: "readTime" },
  { id: READ_IDENTITY, name: "read-identity", key: "readIdentity" },
];

export function commandById(id: number): CommandDescriptor | undefined {
  return COMMANDS.find((command) => command.id === id);
}

export function commandName(id: number): string {
  return commandById(id)?.name ?? `unknown-0x${toHex(id)}`;
}

export function isResponseControl(control: number): boolean {
  return (control & RESPONSE_BIT) !== 0;
}

export type PayloadKind =
  | "readTimeRequest"
  | "readTimeResponse"
  | "readIdentityRequest"
  | "readIdentityResponse"
  | "ack"
  | "unknown";

export type PayloadError =
  | "emptyPayload"
  | "invalidTimestamp"
  | "invalidIdentity"
  | "invalidLengthPayload";

export interface IdentityFields {
  model: string;
  serial: string;
  firmware: string;
}

export interface ParsedPayload {
  kind: PayloadKind;
  commandId?: number;
  commandName: string;
  value?: string;
  identity?: IdentityFields;
  error?: PayloadError;
}

export function parseIdentity(text: string): IdentityFields | null {
  const parts = text.split(IDENTITY_SEPARATOR);
  if (parts.length !== IDENTITY_PARTS || parts.some((part) => part.trim() === "")) return null;
  const [model = "", serial = "", firmware = ""] = parts;
  return { model, serial, firmware };
}

function parseReadTime(id: number, body: readonly number[], isResponse: boolean): ParsedPayload {
  const name = commandName(id);
  if (!isResponse) return { kind: "readTimeRequest", commandId: id, commandName: name };
  const value = bytesToAscii(body);
  let error: PayloadError | undefined;
  if (body.length !== READ_TIME_LAYOUT.length) error = "invalidLengthPayload";
  else if (!TIMESTAMP_PATTERN.test(value)) error = "invalidTimestamp";
  return { kind: "readTimeResponse", commandId: id, commandName: name, value, error };
}

function parseReadIdentity(
  id: number,
  body: readonly number[],
  isResponse: boolean,
): ParsedPayload {
  const name = commandName(id);
  if (!isResponse) return { kind: "readIdentityRequest", commandId: id, commandName: name };
  const value = bytesToAscii(body);
  const identity = parseIdentity(value);
  return identity
    ? { kind: "readIdentityResponse", commandId: id, commandName: name, value, identity }
    : {
        kind: "readIdentityResponse",
        commandId: id,
        commandName: name,
        value,
        error: "invalidIdentity",
      };
}

/**
 * Interprets a frame's DATA field. The direction comes from the control byte:
 * a request and its answer carry the same command id.
 */
export function parsePayload(data: readonly number[], isResponse: boolean): ParsedPayload {
  const [id, ...body] = data;
  if (id === undefined) return { kind: "unknown", commandName: "—", error: "emptyPayload" };

  if (id === READ_TIME) return parseReadTime(id, body, isResponse);
  if (id === READ_IDENTITY) return parseReadIdentity(id, body, isResponse);

  const value = bytesToAscii(body);
  if (isResponse && value === ACK_BODY) {
    return { kind: "ack", commandId: id, commandName: commandName(id), value };
  }
  return {
    kind: "unknown",
    commandId: id,
    commandName: commandName(id),
    value: value || undefined,
  };
}

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

/** A Date the way the wire carries it: naive local wall clock, no zone. */
export function formatDeviceTime(date: Date): string {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

export function buildRequest(commandId: number): number[] {
  return [commandId];
}

export function buildReadTimeResponse(date: Date): number[] {
  return [READ_TIME, ...asciiBytes(formatDeviceTime(date))];
}

export function buildReadIdentityResponse(identity: IdentityFields): number[] {
  const body = [identity.model, identity.serial, identity.firmware].join(IDENTITY_SEPARATOR);
  return [READ_IDENTITY, ...asciiBytes(body)];
}
