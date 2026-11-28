import { describe, expect, it } from "vitest";
import { apiFaults, apiStatus, fakeClient, jsonResponse } from "@/test/fixtures";
import { API_BASE, ApiError, BAD_SHAPE, NO_ANSWER } from "./client";
import { gatewayStatusSchema } from "./schema";

describe("schema", () => {
  it("fills defaults for fields an older gateway does not send", () => {
    const status = gatewayStatusSchema.parse({});
    expect(status.state).toBe("unspecified");
    expect(status.clock.state).toBe("unknown");
    expect(status.health.availability).toBe(0);
    expect(status.schedule.mode).toBe("");
  });

  it("fails loudly on a wrong shape", () => {
    expect(gatewayStatusSchema.safeParse({ successfulReads: "ten" }).success).toBe(false);
    expect(gatewayStatusSchema.safeParse({ health: { availability: 2 } }).success).toBe(false);
  });
});

describe("api client", () => {
  it("reads through the upstream prefix with no cache", async () => {
    const { client, calls } = fakeClient(() => jsonResponse(apiStatus()));
    const status = await client.gatewayStatus();
    expect(status.deviceName).toBe("Meter 1");
    expect(calls[0]?.url).toBe(`${API_BASE}/gateway/status`);
    expect(calls[0]?.init?.cache).toBe("no-store");
  });

  it("unwraps list and command envelopes", async () => {
    const { client, calls } = fakeClient((url) =>
      url.includes("events")
        ? jsonResponse({ events: [{ id: 1, direction: "TX" }] })
        : jsonResponse({ status: apiStatus({ state: "stopped" }) }),
    );
    expect(await client.gatewayEvents(5)).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${API_BASE}/gateway/events?limit=5`);
    expect((await client.stopPolling()).state).toBe("stopped");
    expect(calls[1]?.init?.method).toBe("POST");
  });

  it("sends settings and faults as JSON with PUT", async () => {
    const { client, calls } = fakeClient((url) =>
      url.includes("fault")
        ? jsonResponse({ faultMode: apiFaults({ noResponse: true }) })
        : jsonResponse({ settings: {}, status: apiStatus() }),
    );
    const faults = await client.setFaultMode(apiFaults({ noResponse: true }));
    expect(faults.noResponse).toBe(true);
    expect(calls[0]?.init?.method).toBe("PUT");
    expect(JSON.parse(String(calls[0]?.init?.body)).noResponse).toBe(true);
    await client.updateSettings(gatewayStatusSchema.parse({}) as never);
    expect(calls[1]?.url).toBe(`${API_BASE}/gateway/settings`);
  });

  it("carries the API's own error envelope", async () => {
    const { client } = fakeClient(() =>
      jsonResponse({ error: { code: "INVALID_ARGUMENT", message: "offset too large" } }, 400),
    );
    const error = await client.gatewayStatus().catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: "INVALID_ARGUMENT",
      message: "offset too large",
    });
    expect((error as ApiError).offline).toBe(false);
  });

  it("reads a bare 5xx from the proxy as the API being offline", async () => {
    const { client } = fakeClient(() => new Response("bad gateway", { status: 502 }));
    const error = (await client.gatewayStatus().catch((cause: unknown) => cause)) as ApiError;
    expect(error.code).toBe(NO_ANSWER);
    expect(error.message).toBe("HTTP 502");
    expect(error.offline).toBe(true);
  });

  it("reads a 503 with an envelope as the gateway failing, not the API", async () => {
    const { client } = fakeClient(() =>
      jsonResponse({ error: { code: "UNAVAILABLE", message: "gateway down" } }, 503),
    );
    const error = (await client.gatewayStatus().catch((cause: unknown) => cause)) as ApiError;
    expect(error.offline).toBe(false);
  });

  it("reports a network failure as offline", async () => {
    const { client } = fakeClient(() => {
      throw new TypeError("Failed to fetch");
    });
    const error = (await client.gatewayFleet().catch((cause: unknown) => cause)) as ApiError;
    expect(error).toMatchObject({ status: 0, code: NO_ANSWER, message: "Failed to fetch" });
    expect(error.offline).toBe(true);
  });

  it("refuses a response of the wrong shape", async () => {
    const { client } = fakeClient(() => jsonResponse({ events: "nope" }));
    const error = (await client.gatewayEvents(1).catch((cause: unknown) => cause)) as ApiError;
    expect(error.code).toBe(BAD_SHAPE);
  });
});
