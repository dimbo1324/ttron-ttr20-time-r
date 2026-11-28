import { DEFAULT_ADAPTER_ADDRESS, DEFAULT_IDENTITY } from "@/domain/bench/model";
import {
  buildReadIdentityResponse,
  buildReadTimeResponse,
  buildRequest,
  type ChecksumMode,
  encodeFrame,
  formatHex,
  READ_TIME,
  REQUEST_CONTROL,
  RESPONSE_CONTROL,
} from "@/domain/ft12";

export type SampleKey = "sampleRequest" | "sampleResponse" | "sampleIdentity" | "sampleBroken";

/** A fixed instant, so the samples read the same on every load. */
const SAMPLE_TIME = new Date(2026, 8, 2, 22, 41, 15);
const CHECKSUM_FLIP = 0x01;

export function sampleFrame(key: SampleKey, mode: ChecksumMode): string {
  const address = DEFAULT_ADAPTER_ADDRESS;
  switch (key) {
    case "sampleRequest":
      return formatHex(encodeFrame(REQUEST_CONTROL, address, buildRequest(READ_TIME), mode));
    case "sampleResponse":
      return formatHex(
        encodeFrame(RESPONSE_CONTROL, address, buildReadTimeResponse(SAMPLE_TIME), mode),
      );
    case "sampleIdentity":
      return formatHex(
        encodeFrame(RESPONSE_CONTROL, address, buildReadIdentityResponse(DEFAULT_IDENTITY), mode),
      );
    case "sampleBroken": {
      const frame = encodeFrame(REQUEST_CONTROL, address, buildRequest(READ_TIME), mode);
      const index = frame.length - 2;
      frame[index] = (frame[index] ?? 0) ^ CHECKSUM_FLIP;
      return formatHex(frame);
    }
  }
}

export const SAMPLE_KEYS: readonly SampleKey[] = [
  "sampleRequest",
  "sampleResponse",
  "sampleIdentity",
  "sampleBroken",
];

export interface BuilderInput {
  address: number;
  commandId: number;
  response: boolean;
}

/** The builder's request or response frame, as hex. */
export function buildFrame(input: BuilderInput, mode: ChecksumMode): string {
  const control = input.response ? RESPONSE_CONTROL : REQUEST_CONTROL;
  return formatHex(encodeFrame(control, input.address, buildRequest(input.commandId), mode));
}
