import { useMemo } from "react";
import { createFormatter, type Formatter } from "@/shared/lib/format";
import { type Locale, usePreferences } from "@/store/preferences";
import { type Dictionary, en } from "./en";
import { ru } from "./ru";

export type { Dictionary };

export const DICTIONARIES: Record<Locale, Dictionary> = { en, ru };

/** BCP 47 tags for Intl, which is stricter than our two-letter keys need. */
const INTL_LOCALE: Record<Locale, string> = { en: "en-GB", ru: "ru-RU" };

export const LOCALE_LABEL: Record<Locale, string> = { en: "EN", ru: "RU" };

export interface I18n {
  locale: Locale;
  t: Dictionary;
  format: Formatter;
}

export function useI18n(): I18n {
  const locale = usePreferences((s) => s.locale);
  return useMemo(() => {
    const t = DICTIONARIES[locale];
    return { locale, t, format: createFormatter(INTL_LOCALE[locale], t.units) };
  }, [locale]);
}
