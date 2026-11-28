import { describe, expect, it } from "vitest";
import {
  appendBounded,
  availability,
  buildClockReport,
  clamp,
  classifySkew,
  computeDrift,
  EMPTY_CLOCK_REPORT,
  EMPTY_HEALTH,
  firstPollAt,
  HEALTH_WINDOW_SIZE,
  type HealthPolicy,
  type HealthSnapshot,
  instantToMs,
  linearFit,
  MIN_DRIFT_SPAN_MS,
  MS_PER_DAY,
  MS_PER_MINUTE,
  mean,
  median,
  nextPollAt,
  percentile,
  recordOutcome,
  type SkewSample,
  sampleSkew,
  toClockState,
  toHealthState,
  toScheduleMode,
  truncateToSecond,
} from "./index";

const THRESHOLDS = { warnMs: 2000, criticalMs: 30_000 };
const POLICY: HealthPolicy = { degradeAfter: 3, offlineAfter: 5, recoverAfter: 2 };

describe("stats", () => {
  it("computes median, mean and percentiles", () => {
    expect(median([])).toBe(0);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(mean([])).toBe(0);
    expect(mean([1, 2, 3])).toBe(2);
    expect(percentile([], 0.5)).toBe(0);
    expect(percentile([10, 20, 30, 40, 50], 0.95)).toBe(50);
    expect(percentile([10, 20, 30], -1)).toBe(10);
    expect(percentile([10, 20, 30], 7)).toBe(30);
  });

  it("does not mutate its input", () => {
    const values = [3, 1, 2];
    median(values);
    percentile(values, 0.5);
    expect(values).toEqual([3, 1, 2]);
  });

  it("clamps and keeps the newest items", () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(appendBounded([1, 2, 3], [4, 5], 3)).toEqual([3, 4, 5]);
    expect(appendBounded([1], [2], 5)).toEqual([1, 2]);
  });

  it("fits a straight line exactly", () => {
    const fit = linearFit([0, 1, 2, 3], [1, 3, 5, 7]);
    expect(fit?.slope).toBeCloseTo(2);
    expect(fit?.intercept).toBeCloseTo(1);
    expect(fit?.r2).toBeCloseTo(1);
  });

  it("has no fit without variance in x or with one point", () => {
    expect(linearFit([1, 1, 1], [1, 2, 3])).toBeNull();
    expect(linearFit([1], [1])).toBeNull();
  });

  it("reports zero R² for a flat series", () => {
    expect(linearFit([0, 1, 2], [5, 5, 5])?.r2).toBe(0);
  });
});

describe("time", () => {
  it("parses instants and treats garbage as never", () => {
    expect(instantToMs("1970-01-01T00:00:01Z")).toBe(1000);
    expect(instantToMs(undefined)).toBe(0);
    expect(instantToMs("not a time")).toBe(0);
  });

  it("truncates to whole seconds", () => {
    expect(truncateToSecond(12_999)).toBe(12_000);
  });
});

describe("schedule", () => {
  it("counts an interval from now", () => {
    expect(nextPollAt(1_000, "interval", 5_000, 0)).toBe(6_000);
  });

  it("lands an aligned schedule on boundary plus offset", () => {
    expect(nextPollAt(61_000, "aligned", 60_000, 5_000)).toBe(65_000);
    expect(nextPollAt(65_000, "aligned", 60_000, 5_000)).toBe(125_000);
    expect(nextPollAt(66_000, "aligned", 60_000, 5_000)).toBe(125_000);
  });

  it("keeps its phase across arbitrary start times", () => {
    for (const now of [0, 1, 4_999, 5_000, 123_456]) {
      const next = nextPollAt(now, "aligned", 10_000, 2_000);
      expect(next).toBeGreaterThan(now);
      expect((next - 2_000) % 10_000).toBe(0);
    }
  });

  it("never loops on a non-positive interval", () => {
    expect(nextPollAt(100, "aligned", 0, 0)).toBe(100);
  });

  it("polls an interval schedule immediately but waits for an aligned boundary", () => {
    expect(firstPollAt(1_000, "interval", 5_000, 0)).toBe(1_000);
    expect(firstPollAt(1_000, "aligned", 5_000, 0)).toBe(5_000);
  });

  it("narrows unknown modes to interval", () => {
    expect(toScheduleMode("aligned")).toBe("aligned");
    expect(toScheduleMode("calendar")).toBe("interval");
  });
});

function samplesOver(spanMs: number, skews: number[]): SkewSample[] {
  const step = spanMs / Math.max(1, skews.length - 1);
  return skews.map((skewMs, index) => ({ at: index * step, skewMs, roundTripMs: 10 }));
}

describe("clock", () => {
  it("classifies by magnitude, both signs alike", () => {
    expect(classifySkew(0, THRESHOLDS)).toBe("ok");
    expect(classifySkew(-2_000, THRESHOLDS)).toBe("warn");
    expect(classifySkew(29_999, THRESHOLDS)).toBe("warn");
    expect(classifySkew(-30_000, THRESHOLDS)).toBe("critical");
  });

  it("measures skew against the midpoint of the round trip", () => {
    expect(sampleSkew(1_000, 1_100, 2_050)).toEqual({ at: 1_050, skewMs: 1_000, roundTripMs: 100 });
    expect(sampleSkew(1_000, 900, 1_000).roundTripMs).toBe(0);
  });

  it("estimates drift per day over a long enough window", () => {
    const drift = computeDrift(samplesOver(2 * 60 * MS_PER_MINUTE, [0, 1_000, 2_000]));
    expect(drift.determined).toBe(true);
    expect(drift.perDayMs).toBeCloseTo(24_000);
    expect(drift.fit).toBeCloseTo(1);
  });

  it("refuses a drift over a window shorter than the minimum span", () => {
    const drift = computeDrift(samplesOver(MIN_DRIFT_SPAN_MS - 1, [0, 1_000, 2_000]));
    expect(drift).toEqual({ perDayMs: 0, determined: false, fit: 0 });
  });

  it("refuses a drift from too few samples", () => {
    expect(computeDrift(samplesOver(MS_PER_DAY, [0, 1]))).toMatchObject({ determined: false });
  });

  it("judges on the median once there are enough samples", () => {
    const report = buildClockReport(samplesOver(MS_PER_MINUTE, [0, 0, 0, 50_000]), THRESHOLDS);
    expect(report.state).toBe("ok");
    expect(report.skewMs).toBe(50_000);
    expect(report.minMs).toBe(0);
    expect(report.maxMs).toBe(50_000);
    expect(report.samples).toBe(4);
  });

  it("judges on the latest sample while the window is short", () => {
    expect(buildClockReport(samplesOver(1_000, [0, 5_000]), THRESHOLDS).state).toBe("warn");
  });

  it("reports unknown with no samples", () => {
    expect(buildClockReport([], THRESHOLDS)).toBe(EMPTY_CLOCK_REPORT);
  });

  it("narrows state names from the wire", () => {
    expect(toClockState("critical")).toBe("critical");
    expect(toClockState("bogus")).toBe("unknown");
    expect(toHealthState("degraded")).toBe("degraded");
    expect(toHealthState("")).toBe("unknown");
  });
});

function run(outcomes: boolean[], start: HealthSnapshot = EMPTY_HEALTH): HealthSnapshot {
  return outcomes.reduce((snapshot, ok) => recordOutcome(snapshot, ok, POLICY, 10), start);
}

describe("health", () => {
  it("goes online on the first success", () => {
    expect(run([true]).state).toBe("online");
  });

  it("degrades and then goes offline on consecutive failures", () => {
    expect(run([true, false, false]).state).toBe("online");
    expect(run([true, false, false, false]).state).toBe("degraded");
    expect(run([true, false, false, false, false, false]).state).toBe("offline");
  });

  it("needs several successes to recover, not one", () => {
    const offline = run([false, false, false, false, false]);
    expect(offline.state).toBe("offline");
    expect(run([true], offline).state).toBe("offline");
    expect(run([true, true], offline).state).toBe("online");
  });

  it("resets the opposite streak and counts totals", () => {
    const snapshot = run([true, true, false]);
    expect(snapshot.consecutiveFailures).toBe(1);
    expect(snapshot.consecutiveSuccesses).toBe(0);
    expect(snapshot.successes).toBe(2);
    expect(snapshot.failures).toBe(1);
    expect(snapshot.latencies).toEqual([10, 10]);
  });

  it("keeps a bounded window", () => {
    const snapshot = run(Array.from({ length: HEALTH_WINDOW_SIZE + 10 }, () => true));
    expect(snapshot.window).toHaveLength(HEALTH_WINDOW_SIZE);
    expect(snapshot.latencies).toHaveLength(HEALTH_WINDOW_SIZE);
  });

  it("computes availability over the window", () => {
    expect(availability([])).toBe(0);
    expect(availability([true, false, true, true])).toBe(0.75);
  });
});
