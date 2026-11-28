import { create } from "zustand";
import { oneOf, readJson, writeJson } from "@/shared/lib/storage";
import { TELEMETRY_SOURCES, type TelemetrySource } from "@/telemetry/types";

export const THEMES = ["midnight", "paper"] as const;
export type Theme = (typeof THEMES)[number];

export const LOCALES = ["en", "ru"] as const;
export type Locale = (typeof LOCALES)[number];

export const CARD_IDS = [
  "overview",
  "monitor",
  "gateway",
  "emulator",
  "analyzer",
  "reference",
] as const;
export type CardId = (typeof CARD_IDS)[number];

export const PREFERENCES_KEY = "ft12.console.preferences";

export interface Preferences {
  theme: Theme;
  locale: Locale;
  source: TelemetrySource;
  card: CardId;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "midnight",
  locale: "ru",
  source: "bench",
  card: "overview",
};

/** Russian is the primary language; English when the browser asks for anything else. */
export function browserLocale(languages: readonly string[]): Locale {
  const first = languages[0]?.toLowerCase() ?? "ru";
  return first.startsWith("en") ? "en" : "ru";
}

/** Whatever was stored, narrowed field by field; garbage falls back to defaults. */
export function parsePreferences(
  value: unknown,
  fallbackLocale: Locale = DEFAULT_PREFERENCES.locale,
): Preferences {
  const stored = (typeof value === "object" && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  return {
    theme: oneOf(stored.theme, THEMES, DEFAULT_PREFERENCES.theme),
    locale: oneOf(stored.locale, LOCALES, fallbackLocale),
    source: oneOf(stored.source, TELEMETRY_SOURCES, DEFAULT_PREFERENCES.source),
    card: oneOf(stored.card, CARD_IDS, DEFAULT_PREFERENCES.card),
  };
}

/** A `#monitor` style hash wins over the stored card, so links are shareable. */
export function cardFromHash(hash: string): CardId | null {
  const id = hash.replace(/^#/, "");
  return (CARD_IDS as readonly string[]).includes(id) ? (id as CardId) : null;
}

interface PreferencesState extends Preferences {
  /** Overview of all cards at once, toggled with G. */
  gridOpen: boolean;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setLocale: (locale: Locale) => void;
  setSource: (source: TelemetrySource) => void;
  setCard: (card: CardId) => void;
  setGridOpen: (open: boolean) => void;
}

function initialPreferences(): Preferences {
  const languages = typeof navigator === "undefined" ? [] : navigator.languages;
  const stored = parsePreferences(readJson(PREFERENCES_KEY), browserLocale(languages));
  const hashed = typeof window === "undefined" ? null : cardFromHash(window.location.hash);
  return hashed ? { ...stored, card: hashed } : stored;
}

export const usePreferences = create<PreferencesState>()((set, get) => {
  const persist = (patch: Partial<Preferences>) => {
    set(patch);
    const { theme, locale, source, card } = get();
    writeJson(PREFERENCES_KEY, { theme, locale, source, card });
  };

  return {
    ...initialPreferences(),
    gridOpen: false,
    setTheme: (theme) => persist({ theme }),
    toggleTheme: () => persist({ theme: get().theme === "midnight" ? "paper" : "midnight" }),
    setLocale: (locale) => persist({ locale }),
    setSource: (source) => {
      if (get().source !== source) persist({ source });
    },
    setCard: (card) => {
      if (get().card !== card) persist({ card });
    },
    setGridOpen: (gridOpen) => set({ gridOpen }),
  };
});
