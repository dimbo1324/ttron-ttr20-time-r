import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFaults, apiStatus, deferred, fakeClient, jsonResponse } from "@/test/fixtures";
import { createBenchStore } from "./benchStore";
import {
  createLiveStore,
  describeFailure,
  FAULT_WRITE_DEBOUNCE_MS,
  LIVE_MAX_EVENTS,
} from "./liveStore";
import {
  browserLocale,
  cardFromHash,
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  parsePreferences,
  usePreferences,
} from "./preferences";

describe("bench store", () => {
  let now = 1_000_000;
  const store = () => createBenchStore({ now: () => now, random: () => 0.999 });

  beforeEach(() => {
    now = 1_000_000;
  });

  it("starts, polls on schedule and stops", () => {
    const bench = store();
    bench.getState().patchSettings({ scheduleMode: "interval", intervalMs: 1000 });
    bench.getState().start();
    bench.getState().tick();
    expect(bench.getState().runtime.cycle).toBe(1);
    bench.getState().tick();
    expect(bench.getState().runtime.cycle).toBe(1);
    // An interval counts from the end of the previous exchange, not its start.
    now = bench.getState().runtime.nextPollAt;
    bench.getState().tick();
    expect(bench.getState().runtime.cycle).toBe(2);
    bench.getState().stop();
    expect(bench.getState().runtime.running).toBe(false);
  });

  it("does not replace state when a tick has nothing to do", () => {
    const bench = store();
    const before = bench.getState().runtime;
    bench.getState().tick();
    expect(bench.getState().runtime).toBe(before);
  });

  it("polls on demand only while running", () => {
    const bench = store();
    bench.getState().pollNow();
    expect(bench.getState().runtime.cycle).toBe(0);
    bench.getState().start();
    bench.getState().pollNow();
    expect(bench.getState().runtime.cycle).toBe(1);
  });

  it("re-plans the next poll when the schedule changes while running", () => {
    const bench = store();
    bench.getState().start();
    bench.getState().patchSettings({ scheduleMode: "interval", intervalMs: 2000 });
    expect(bench.getState().runtime.nextPollAt).toBe(now + 2000);
    const planned = bench.getState().runtime.nextPollAt;
    bench.getState().patchSettings({ warnMs: 100 });
    expect(bench.getState().runtime.nextPollAt).toBe(planned);
  });

  it("restarts the drift origin only when the drift rate changes", () => {
    const bench = store();
    now += 5000;
    bench.getState().patchFaults({ responseDelayMs: 10 });
    expect(bench.getState().runtime.clockOrigin).toBe(1_000_000);
    bench.getState().patchFaults({ clockDriftPerDayMs: 1000 });
    expect(bench.getState().runtime.clockOrigin).toBe(1_005_000);
  });

  it("masks the adapter address and edits the nameplate", () => {
    const bench = store();
    bench.getState().setAdapterAddress(0x1fe);
    bench.getState().setIdentity({ serial: "X" });
    bench.getState().setChecksumMode("crc16");
    const { config } = bench.getState();
    expect(config.adapterAddress).toBe(0xfe);
    expect(config.identity.serial).toBe("X");
    expect(config.checksumMode).toBe("crc16");
  });

  it("resets the runtime and clears the log", () => {
    const bench = store();
    bench.getState().start();
    bench.getState().clearEvents();
    expect(bench.getState().runtime.events).toEqual([]);
    bench.getState().reset();
    expect(bench.getState().runtime.running).toBe(false);
  });
});

describe("live store", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("commits status, log, history and fleet together", async () => {
    const { client } = fakeClient((url) => {
      if (url.includes("status")) return jsonResponse(apiStatus({ lastError: "" }));
      if (url.includes("events")) return jsonResponse({ events: [{ id: 1, direction: "TX" }] });
      if (url.includes("history")) return jsonResponse({ clockSamples: [] });
      return jsonResponse({ devices: [] });
    });
    const live = createLiveStore(client);
    await live.getState().refresh();
    const state = live.getState();
    expect(state.link).toBe("ready");
    expect(state.status?.deviceId).toBe("dev-1");
    expect(state.events).toHaveLength(1);
    expect(state.history).not.toBeNull();
    expect(state.fleet).not.toBeNull();
  });

  it("survives an older gateway without the newer endpoints", async () => {
    const { client } = fakeClient((url) =>
      url.includes("status") ? jsonResponse(apiStatus()) : new Response("", { status: 404 }),
    );
    const live = createLiveStore(client);
    await live.getState().refresh();
    expect(live.getState().link).toBe("ready");
    expect(live.getState().fleet).toBeNull();
  });

  it("drops everything that describes now when the API goes away, but keeps the log", async () => {
    let up = true;
    const { client } = fakeClient((url) => {
      if (!up) throw new TypeError("Failed to fetch");
      return url.includes("events")
        ? jsonResponse({ events: [{ id: 1, direction: "TX" }] })
        : jsonResponse(url.includes("status") ? apiStatus() : {});
    });
    const live = createLiveStore(client);
    await live.getState().refresh();
    up = false;
    await live.getState().refresh();
    const state = live.getState();
    expect(state.link).toBe("unreachable");
    expect(state.status).toBeNull();
    expect(state.fleet).toBeNull();
    expect(state.events).toHaveLength(1);
  });

  it("caps the log it keeps", async () => {
    const events = Array.from({ length: LIVE_MAX_EVENTS + 50 }, (_, id) => ({
      id,
      direction: "TX",
    }));
    const { client } = fakeClient((url) =>
      jsonResponse(url.includes("events") ? { events } : url.includes("status") ? apiStatus() : {}),
    );
    const live = createLiveStore(client);
    await live.getState().refresh();
    expect(live.getState().events).toHaveLength(LIVE_MAX_EVENTS);
  });

  it("never runs two refreshes at once", async () => {
    const gate = deferred<Response>();
    const { client, calls } = fakeClient((url) =>
      url.includes("status") ? gate.promise : jsonResponse({}),
    );
    const live = createLiveStore(client);
    const first = live.getState().refresh();
    await live.getState().refresh();
    expect(calls.filter((call) => call.url.includes("status"))).toHaveLength(1);
    gate.resolve(jsonResponse(apiStatus()));
    await first;
  });

  it("discards an answer that arrives after a reset", async () => {
    const gate = deferred<Response>();
    const { client } = fakeClient((url) =>
      url.includes("status") ? gate.promise : jsonResponse({}),
    );
    const live = createLiveStore(client);
    const pending = live.getState().refresh();
    live.getState().reset();
    gate.resolve(jsonResponse(apiStatus()));
    await pending;
    expect(live.getState().status).toBeNull();
    expect(live.getState().link).toBe("connecting");
  });

  it("routes a refused setting to its own banner and keeps the link", async () => {
    const { client } = fakeClient(() =>
      jsonResponse({ error: { code: "INVALID_ARGUMENT", message: "offset too large" } }, 400),
    );
    const live = createLiveStore(client);
    await live.getState().setSettings({} as never);
    expect(live.getState().settingsError).toBe("offset too large");
    expect(live.getState().busy).toBe(false);
  });

  it("reports an unreachable API on a command as a link failure", async () => {
    const { client } = fakeClient(() => {
      throw new TypeError("offline");
    });
    const live = createLiveStore(client);
    await live.getState().start();
    expect(live.getState().link).toBe("unreachable");
    expect(live.getState().busy).toBe(false);
  });

  it("debounces fault writes and sends only the last value", async () => {
    vi.useFakeTimers();
    const { client, calls } = fakeClient((url, init) =>
      url.includes("fault") && init?.method === "PUT"
        ? jsonResponse({ faultMode: JSON.parse(String(init.body)) })
        : jsonResponse(apiFaults()),
    );
    const live = createLiveStore(client);
    await live.getState().loadFaults();
    const first = live.getState().setFaults({ responseDelayMs: 100 });
    const second = live.getState().setFaults({ responseDelayMs: 200 });
    expect(live.getState().faults?.responseDelayMs).toBe(200);
    await first;
    await vi.advanceTimersByTimeAsync(FAULT_WRITE_DEBOUNCE_MS);
    await second;
    const writes = calls.filter((call) => call.init?.method === "PUT");
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0]?.init?.body)).responseDelayMs).toBe(200);
  });

  it("rolls a refused fault change back to what the emulator confirmed", async () => {
    vi.useFakeTimers();
    const { client } = fakeClient((_, init) =>
      init?.method === "PUT"
        ? jsonResponse({ error: { code: "INVALID_ARGUMENT", message: "no" } }, 400)
        : jsonResponse(apiFaults({ responseDelayMs: 5 })),
    );
    const live = createLiveStore(client);
    await live.getState().loadFaults();
    const write = live.getState().setFaults({ responseDelayMs: 900 });
    await vi.advanceTimersByTimeAsync(FAULT_WRITE_DEBOUNCE_MS);
    await write;
    expect(live.getState().faults?.responseDelayMs).toBe(5);
  });

  it("describes non-API failures as unreachable", () => {
    expect(describeFailure(new Error("boom"))).toEqual({ link: "unreachable", error: "boom" });
    expect(describeFailure("weird")).toEqual({ link: "unreachable", error: "unknown error" });
  });
});

describe("preferences", () => {
  it("narrows stored garbage field by field", () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(
      parsePreferences({ theme: "paper", locale: "de", source: "live", card: "nope" }),
    ).toEqual({
      ...DEFAULT_PREFERENCES,
      theme: "paper",
      source: "live",
    });
  });

  it("defaults to Russian unless the browser prefers English", () => {
    expect(browserLocale(["en-US", "ru"])).toBe("en");
    expect(browserLocale(["ru-RU"])).toBe("ru");
    expect(browserLocale(["de-DE"])).toBe("ru");
    expect(browserLocale([])).toBe("ru");
    expect(parsePreferences({}, "en").locale).toBe("en");
  });

  it("reads a card from the URL hash", () => {
    expect(cardFromHash("#monitor")).toBe("monitor");
    expect(cardFromHash("#../etc")).toBeNull();
    expect(cardFromHash("")).toBeNull();
  });

  it("persists every change", () => {
    usePreferences.getState().setTheme("paper");
    usePreferences.getState().setCard("analyzer");
    usePreferences.getState().toggleTheme();
    const stored = JSON.parse(window.localStorage.getItem(PREFERENCES_KEY) ?? "{}");
    expect(stored).toMatchObject({ theme: "midnight", card: "analyzer" });
  });

  it("keeps working when storage throws", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => usePreferences.getState().setLocale("ru")).not.toThrow();
    expect(usePreferences.getState().locale).toBe("ru");
    setItem.mockRestore();
    usePreferences.getState().setLocale("ru");
  });
});
