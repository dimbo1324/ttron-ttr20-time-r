/** Small numeric helpers shared by the clock and health models. */

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  if (sorted.length % 2 === 1) return upper;
  return ((sorted[middle - 1] ?? 0) + upper) / 2;
}

/** Nearest-rank percentile; `quantile` is clamped to [0, 1]. */
export function percentile(values: readonly number[], quantile: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const q = Math.min(1, Math.max(0, quantile));
  const index = Math.round((sorted.length - 1) * q);
  return sorted[index] ?? 0;
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Keeps the newest `limit` items of `items` followed by `added`. */
export function appendBounded<T>(items: readonly T[], added: readonly T[], limit: number): T[] {
  const next = [...items, ...added];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

export interface LinearFit {
  slope: number;
  intercept: number;
  /** Coefficient of determination, 0 when undefined. */
  r2: number;
}

/** Ordinary least squares; null when x has no variance. */
export function linearFit(xs: readonly number[], ys: readonly number[]): LinearFit | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  const meanX = mean(xs.slice(0, n));
  const meanY = mean(ys.slice(0, n));

  let covariance = 0;
  let varianceX = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = (xs[i] ?? 0) - meanX;
    covariance += dx * ((ys[i] ?? 0) - meanY);
    varianceX += dx * dx;
  }
  if (varianceX === 0) return null;

  const slope = covariance / varianceX;
  const intercept = meanY - slope * meanX;

  let residual = 0;
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const y = ys[i] ?? 0;
    residual += (y - (intercept + slope * (xs[i] ?? 0))) ** 2;
    total += (y - meanY) ** 2;
  }
  const r2 = total === 0 ? 0 : 1 - residual / total;
  return { slope, intercept, r2: Number.isFinite(r2) ? r2 : 0 };
}
