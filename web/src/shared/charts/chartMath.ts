/** Geometry for the small SVG charts, kept pure so it can be tested numerically. */

export interface Extent {
  min: number;
  max: number;
}

/** The extent of `values`, widened so a flat series still has height. */
export function extentOf(values: readonly number[], include: readonly number[] = []): Extent {
  const all = [...values, ...include].filter(Number.isFinite);
  if (all.length === 0) return { min: 0, max: 1 };
  const min = Math.min(...all);
  const max = Math.max(...all);
  if (min === max) return { min: min - 1, max: max + 1 };
  return { min, max };
}

/** Linear map from `extent` onto [from, to]; `to` may be below `from` for an inverted axis. */
export function scaleLinear(extent: Extent, from: number, to: number): (value: number) => number {
  const span = extent.max - extent.min;
  return (value) => from + ((value - extent.min) / span) * (to - from);
}

export interface Point {
  x: number;
  y: number;
}

const COORD_DIGITS = 2;

/** An SVG path through `points`; empty for fewer than one point. */
export function linePath(points: readonly Point[]): string {
  return points
    .map((point, index) => {
      const command = index === 0 ? "M" : "L";
      return `${command}${point.x.toFixed(COORD_DIGITS)} ${point.y.toFixed(COORD_DIGITS)}`;
    })
    .join(" ");
}

/** Evenly spaced points for a series indexed 0..n-1. */
export function seriesPoints(
  values: readonly number[],
  width: number,
  height: number,
  padding: number,
  extent: Extent = extentOf(values),
): Point[] {
  if (values.length === 0) return [];
  const toY = scaleLinear(extent, height - padding, padding);
  const step = values.length > 1 ? (width - padding * 2) / (values.length - 1) : 0;
  return values.map((value, index) => ({ x: padding + index * step, y: toY(value) }));
}

/** Positions of tick instants inside [start, end] as fractions in [0, 1]. */
export function tickFractions(ticks: readonly number[], start: number, end: number): number[] {
  const span = end - start;
  if (span <= 0) return [];
  return ticks.filter((tick) => tick >= start && tick <= end).map((tick) => (tick - start) / span);
}

/** Where `value` sits on a symmetric gauge of half-width `limit`, as a fraction in [0, 1]. */
export function gaugeFraction(value: number, limit: number): number {
  if (limit <= 0 || !Number.isFinite(value)) return 0.5;
  const clamped = Math.max(-limit, Math.min(limit, value));
  return (clamped + limit) / (2 * limit);
}
