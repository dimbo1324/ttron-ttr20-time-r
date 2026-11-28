import { Moon, Sun } from "lucide-react";
import { LOCALE_LABEL, useI18n } from "@/i18n";
import { cn } from "@/shared/lib/cn";
import { Segmented } from "@/shared/ui/controls";
import { LOCALES, usePreferences } from "@/store/preferences";
import type { LinkState, TelemetrySource } from "@/telemetry/types";

const LINK_DOT: Record<LinkState, string> = {
  ready: "bg-ok",
  connecting: "bg-warn pulse",
  unreachable: "bg-bad",
};

const LINK_LABEL = {
  ready: "linkReady",
  connecting: "linkConnecting",
  unreachable: "linkUnreachable",
} as const satisfies Record<LinkState, string>;

function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-6 w-6 shrink-0" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="var(--c-accent)" />
      <path
        d="M7 20h4l3-8 4 12 3-6h4"
        fill="none"
        stroke="var(--c-ink-inverse)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TopBar({ link }: { link: LinkState }) {
  const { t } = useI18n();
  const theme = usePreferences((s) => s.theme);
  const toggleTheme = usePreferences((s) => s.toggleTheme);
  const locale = usePreferences((s) => s.locale);
  const setLocale = usePreferences((s) => s.setLocale);
  const source = usePreferences((s) => s.source);
  const setSource = usePreferences((s) => s.setSource);
  const dark = theme === "midnight";

  return (
    <header className="glass flex h-[var(--topbar-h)] shrink-0 items-center justify-between gap-3 border-b border-line px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <BrandMark />
        <div className="hidden min-w-0 leading-tight sm:block">
          <p className="text-[13px] font-semibold tracking-tight">{t.brand.name}</p>
          <p className="text-[10.5px] text-ink-mute">{t.brand.tagline}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <output
          className="hidden items-center gap-1.5 text-[11.5px] text-ink-soft md:flex"
          aria-live="polite"
        >
          <span className={cn("h-2 w-2 rounded-full", LINK_DOT[link])} aria-hidden="true" />
          {t.source[LINK_LABEL[link]]}
        </output>

        <Segmented<TelemetrySource>
          label={t.topbar.source}
          value={source}
          onChange={setSource}
          options={[
            { value: "bench", label: t.source.bench, title: t.source.benchHint },
            { value: "live", label: t.source.live, title: t.source.liveHint },
          ]}
        />

        <Segmented
          label={t.topbar.language}
          value={locale}
          onChange={setLocale}
          options={LOCALES.map((value) => ({ value, label: LOCALE_LABEL[value] }))}
          className="hidden sm:inline-flex"
        />

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`${t.topbar.theme}: ${dark ? t.topbar.themeMidnight : t.topbar.themePaper}`}
          title={dark ? t.topbar.themePaper : t.topbar.themeMidnight}
          className="grid h-7 w-7 place-items-center rounded-md border border-line-strong text-ink-soft transition-colors hover:border-line-focus hover:text-ink"
        >
          {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      </div>
    </header>
  );
}
