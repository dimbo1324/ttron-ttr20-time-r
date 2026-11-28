import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBenchStore } from "@/store/benchStore";
import { usePreferences } from "@/store/preferences";
import { renderWithUser, resetStores } from "@/test/render";
import { App } from "./App";

function activeCard(): HTMLElement {
  return screen.getByRole("main").querySelector("[data-card]") as HTMLElement;
}

describe("the card deck", () => {
  beforeEach(() => {
    resetStores();
    window.history.replaceState(null, "", "/");
  });

  it("opens on the overview with every card on the rail", () => {
    renderWithUser(<App />);
    expect(activeCard().dataset.card).toBe("overview");
    const rail = screen.getByRole("navigation", { name: "All cards" });
    expect(within(rail).getAllByRole("button")).toHaveLength(6);
    expect(within(rail).getByRole("button", { current: "page" })).toHaveTextContent("Overview");
  });

  it("flips with the arrow keys, wraps, and jumps with digits", async () => {
    const { user } = renderWithUser(<App />);
    await user.keyboard("{ArrowRight}");
    expect(activeCard().dataset.card).toBe("monitor");
    expect(window.location.hash).toBe("#monitor");
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(activeCard().dataset.card).toBe("reference");
    await user.keyboard("5");
    expect(activeCard().dataset.card).toBe("analyzer");
    await user.keyboard("{Home}");
    expect(activeCard().dataset.card).toBe("overview");
  });

  it("does not flip while the operator types", async () => {
    usePreferences.setState({ card: "analyzer" });
    const { user } = renderWithUser(<App />);
    const input = screen.getAllByRole("textbox")[0] as HTMLElement;
    await user.click(input);
    await user.keyboard("{ArrowRight}3");
    expect(activeCard().dataset.card).toBe("analyzer");
  });

  it("opens the card grid with G and closes it with Escape", async () => {
    const { user } = renderWithUser(<App />);
    await user.keyboard("g");
    const dialog = screen.getByRole("dialog", { name: "All cards" });
    await user.click(within(dialog).getByRole("button", { name: /Polling gateway/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(activeCard().dataset.card).toBe("gateway");
    await user.keyboard("g{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("flips on a horizontal wheel gesture but not a vertical one", () => {
    renderWithUser(<App />);
    const stage = screen.getByRole("main").parentElement as HTMLElement;
    fireEvent.wheel(stage, { deltaX: 0, deltaY: 200 });
    expect(activeCard().dataset.card).toBe("overview");
    fireEvent.wheel(stage, { deltaX: 120, deltaY: 0 });
    expect(activeCard().dataset.card).toBe("monitor");
  });

  it("switches theme and language", async () => {
    const { user } = renderWithUser(<App />);
    await user.click(screen.getByRole("button", { name: /Theme/ }));
    expect(document.documentElement.dataset.theme).toBe("paper");
    await user.click(screen.getByRole("radio", { name: "RU" }));
    expect(document.documentElement.lang).toBe("ru");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Обзор");
  });
});

describe("the bench", () => {
  beforeEach(() => resetStores());

  it("runs a cycle and shows it on the overview and in the monitor", async () => {
    const { user } = renderWithUser(<App />);
    await user.click(screen.getByRole("button", { name: "Start" }));
    await user.click(screen.getByRole("button", { name: "Poll now" }));
    expect(screen.getByText("running")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Counters" })).toHaveTextContent("1");

    await user.keyboard("2");
    const log = screen.getByRole("log");
    expect(within(log).getAllByRole("button").length).toBeGreaterThanOrEqual(3);
    await user.click(within(log).getAllByRole("button", { name: /RX/ })[0] as HTMLElement);
    expect(screen.getByText("Frame is valid")).toBeInTheDocument();
  });

  it("applies a fault scenario from the emulator card", async () => {
    usePreferences.setState({ card: "emulator" });
    const { user } = renderWithUser(<App />);
    await user.click(screen.getByRole("button", { name: "Dead device" }));
    expect(useBenchStore.getState().config.faults.noResponse).toBe(true);
    expect(screen.getByText(/1 active faults/)).toBeInTheDocument();
  });

  it("changes the schedule from the gateway card", async () => {
    usePreferences.setState({ card: "gateway" });
    const { user } = renderWithUser(<App />);
    await user.click(screen.getByRole("radio", { name: "Interval" }));
    await user.selectOptions(screen.getByLabelText("Interval"), "1000");
    const { gateway } = useBenchStore.getState().config;
    expect(gateway.scheduleMode).toBe("interval");
    expect(gateway.intervalMs).toBe(1000);
    expect(gateway.requestTimeoutMs).toBeLessThan(1000);
  });
});

describe("the analyzer and reference", () => {
  beforeEach(() => resetStores({ card: "analyzer" }));

  it("explains a broken checksum", async () => {
    const { user } = renderWithUser(<App />);
    await user.click(screen.getByRole("button", { name: "Broken checksum" }));
    expect(screen.getByText("Frame has errors")).toBeInTheDocument();
    expect(screen.getByText("Checksum mismatch")).toBeInTheDocument();
  });

  it("scans a stream for frames", async () => {
    const { user } = renderWithUser(<App />);
    const stream = screen.getAllByRole("textbox").at(-1) as HTMLElement;
    await user.type(stream, "00 68 03 68 00 01 01 02 16 FF");
    expect(screen.getByText(/1 frames found/)).toBeInTheDocument();
  });

  it("recomputes both checksums as the operator types", async () => {
    usePreferences.setState({ card: "reference" });
    const { user } = renderWithUser(<App />);
    const field = screen.getByLabelText("CONTROL + ADDRESS + DATA");
    await user.clear(field);
    await user.type(field, "31 32 33 34 35 36 37 38 39");
    expect(screen.getByTestId("crc16")).toHaveTextContent("4B37");
    expect(screen.getByTestId("sum")).toHaveTextContent("DD");
  });
});

describe("the live source", () => {
  beforeEach(() => resetStores({ source: "live" }));
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("says plainly when the API is not running", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    renderWithUser(<App />);
    await waitFor(() =>
      expect(screen.getByText("The Go API is not answering")).toBeInTheDocument(),
    );
    expect(screen.getByText("API unreachable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
  });

  it("stops polling the API when the bench is selected again", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    renderWithUser(<App />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    act(() => usePreferences.getState().setSource("bench"));
    const calls = fetchMock.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchMock.mock.calls.length).toBe(calls);
  });
});
