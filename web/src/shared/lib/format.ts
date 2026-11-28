import { MS_PER_MINUTE, MS_PER_SECOND } from "@/domain/monitoring";

/**
 * Locale-aware readouts. The unit symbol and the decimal separator both depend
 * on the locale, and a value compared against a threshold always keeps its
 * sign: -1.4 s and +1.4 s are opposite faults.
 */

export interface FormatUnits {
  ms: string;
  s: string;
  m: string;
  h: string;
  perDay: string;
}

export interface Formatter {
  duration(ms: number, options?: { signed?: boolean }): string;
  driftPerDay(msPerDay: number): string;
  percent(ratio: number, digits?: number): string;
  count(value: number): string;
  clock(at: number, withMillis?: boolean): string;
  date(at: number): string;
}

export const SI_UNITS: FormatUnits = { ms: "ms", s: "s", m: "m", h: "h", perDay: "/day" };

const PLACEHOLDER = "—";
const SUB_MS_LIMIT = 1;
const TWO_DECIMALS_BELOW_MS = 10 * MS_PER_SECOND;
const MINUTES_PER_HOUR = 60;
const SECONDS_PER_MINUTE = 60;
const MS_DIGITS = 3;

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

export function createFormatter(locale: string, units: FormatUnits = SI_UNITS): Formatter {
  const fixed = (value: number, digits: number) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value);

  const duration: Formatter["duration"] = (ms, options = {}) => {
    if (!Number.isFinite(ms)) return PLACEHOLDER;
    if (ms === 0) return `0 ${units.ms}`;

    const sign = ms < 0 ? "-" : options.signed ? "+" : "";
    const value = Math.abs(ms);
    if (value < SUB_MS_LIMIT) return `${sign}${fixed(value, 2)} ${units.ms}`;
    if (value < MS_PER_SECOND) return `${sign}${fixed(Math.round(value), 0)} ${units.ms}`;
    if (value < MS_PER_MINUTE) {
      const digits = value < TWO_DECIMALS_BELOW_MS ? 2 : 1;
      return `${sign}${fixed(value / MS_PER_SECOND, digits)} ${units.s}`;
    }

    const totalSeconds = Math.round(value / MS_PER_SECOND);
    const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
    if (minutes < MINUTES_PER_HOUR) {
      return `${sign}${minutes} ${units.m} ${pad(totalSeconds % SECONDS_PER_MINUTE)} ${units.s}`;
    }
    const hours = Math.floor(minutes / MINUTES_PER_HOUR);
    return `${sign}${hours} ${units.h} ${pad(minutes % MINUTES_PER_HOUR)} ${units.m}`;
  };

  return {
    duration,

    driftPerDay(msPerDay) {
      if (!Number.isFinite(msPerDay) || msPerDay === 0) return `0 ${units.s}${units.perDay}`;
      const sign = msPerDay > 0 ? "+" : "-";
      const seconds = Math.abs(msPerDay) / MS_PER_SECOND;
      let magnitude: string;
      if (seconds < 1) magnitude = `${fixed(Math.round(seconds * MS_PER_SECOND), 0)} ${units.ms}`;
      else if (seconds < SECONDS_PER_MINUTE) {
        magnitude = `${fixed(seconds, seconds < 10 ? 2 : 1)} ${units.s}`;
      } else magnitude = `${fixed(seconds / SECONDS_PER_MINUTE, 1)} ${units.m}`;
      return `${sign}${magnitude}${units.perDay}`;
    },

    percent(ratio, digits = 1) {
      if (!Number.isFinite(ratio)) return PLACEHOLDER;
      return new Intl.NumberFormat(locale, {
        style: "percent",
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(ratio);
    },

    count(value) {
      return new Intl.NumberFormat(locale).format(value);
    },

    clock(at, withMillis = true) {
      const date = new Date(at);
      const base = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
      return withMillis ? `${base}.${pad(date.getMilliseconds(), MS_DIGITS)}` : base;
    },

    // ISO in every locale: nobody should have to guess whether 03-09 is March.
    date(at) {
      const date = new Date(at);
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    },
  };
}
