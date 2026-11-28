import { describe, expect, it } from "vitest";
import {
  extentOf,
  gaugeFraction,
  linePath,
  scaleLinear,
  seriesPoints,
  tickFractions,
} from "./charts/chartMath";
import { cn } from "./lib/cn";
import { createFormatter, SI_UNITS } from "./lib/format";
import { oneOf, readJson, writeJson } from "./lib/storage";

describe("formatter", () => {
  const en = createFormatter("en-GB", SI_UNITS);
  const ru = createFormatter("ru-RU", { ms: "мс", s: "с", m: "мин", h: "ч", perDay: "/сут" });

  it("chooses a unit by magnitude and keeps the sign", () => {
    expect(en.duration(0)).toBe("0 ms");
    expect(en.duration(0.5)).toBe("0.50 ms");
    expect(en.duration(940)).toBe("940 ms");
    expect(en.duration(1420)).toBe("1.42 s");
    expect(en.duration(12_300)).toBe("12.3 s");
    expect(en.duration(125_000)).toBe("2 m 05 s");
    expect(en.duration(3_720_000)).toBe("1 h 02 m");
    expect(en.duration(-1420)).toBe("-1.42 s");
    expect(en.duration(1420, { signed: true })).toBe("+1.42 s");
    expect(en.duration(Number.NaN)).toBe("—");
  });

  it("localises the decimal separator and the units", () => {
    expect(ru.duration(1420)).toBe("1,42 с");
    expect(ru.driftPerDay(45_000)).toBe("+45,0 с/сут");
  });

  it("always signs a drift and picks its unit", () => {
    expect(en.driftPerDay(0)).toBe("0 s/day");
    expect(en.driftPerDay(500)).toBe("+500 ms/day");
    expect(en.driftPerDay(-2500)).toBe("-2.50 s/day");
    expect(en.driftPerDay(120_000)).toBe("+2.0 m/day");
  });

  it("formats percentages, counts, clock and date", () => {
    expect(en.percent(0.987)).toBe("98.7%");
    expect(en.percent(Number.POSITIVE_INFINITY)).toBe("—");
    expect(en.count(12345)).toBe("12,345");
    const at = new Date(2026, 2, 9, 7, 5, 3, 42).getTime();
    expect(en.clock(at)).toBe("07:05:03.042");
    expect(en.clock(at, false)).toBe("07:05:03");
    expect(en.date(at)).toBe("2026-03-09");
  });
});

describe("chart math", () => {
  it("widens a flat extent and includes extra values", () => {
    expect(extentOf([])).toEqual({ min: 0, max: 1 });
    expect(extentOf([5, 5])).toEqual({ min: 4, max: 6 });
    expect(extentOf([1, 3], [0])).toEqual({ min: 0, max: 3 });
  });

  it("scales linearly, inverted axes included", () => {
    const y = scaleLinear({ min: 0, max: 10 }, 100, 0);
    expect(y(0)).toBe(100);
    expect(y(10)).toBe(0);
    expect(y(5)).toBe(50);
  });

  it("lays out a series between the paddings", () => {
    const points = seriesPoints([0, 10], 100, 50, 5);
    expect(points).toEqual([
      { x: 5, y: 45 },
      { x: 95, y: 5 },
    ]);
    expect(seriesPoints([], 100, 50, 5)).toEqual([]);
    expect(linePath(points)).toBe("M5.00 45.00 L95.00 5.00");
    expect(linePath([])).toBe("");
  });

  it("places ticks and gauges as fractions", () => {
    expect(tickFractions([0, 50, 100, 150], 0, 100)).toEqual([0, 0.5, 1]);
    expect(tickFractions([1], 5, 5)).toEqual([]);
    expect(gaugeFraction(0, 10)).toBe(0.5);
    expect(gaugeFraction(20, 10)).toBe(1);
    expect(gaugeFraction(-5, 10)).toBe(0.25);
    expect(gaugeFraction(5, 0)).toBe(0.5);
  });
});

describe("helpers", () => {
  it("merges conflicting Tailwind classes last-wins", () => {
    expect(cn("p-2", false && "hidden", "p-4")).toBe("p-4");
  });

  it("reads storage defensively", () => {
    writeJson("k", { a: 1 });
    expect(readJson("k")).toEqual({ a: 1 });
    window.localStorage.setItem("broken", "{");
    expect(readJson("broken")).toBeNull();
    expect(readJson("missing")).toBeNull();
    expect(oneOf("b", ["a", "b"] as const, "a")).toBe("b");
    expect(oneOf(3, ["a"] as const, "a")).toBe("a");
  });
});
