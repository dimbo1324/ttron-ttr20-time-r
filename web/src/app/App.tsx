import { type ReactNode, useEffect, useMemo } from "react";
import { AnalyzerCard } from "@/features/analyzer/AnalyzerCard";
import { EmulatorCard } from "@/features/emulator/EmulatorCard";
import { GatewayCard } from "@/features/gateway/GatewayCard";
import { MonitorCard } from "@/features/monitor/MonitorCard";
import { OverviewCard } from "@/features/overview/OverviewCard";
import { ReferenceCard } from "@/features/reference/ReferenceCard";
import { useI18n } from "@/i18n";
import { CardDeck, type DeckCard } from "@/shell/CardDeck";
import { TopBar } from "@/shell/TopBar";
import { CARD_IDS, type CardId, usePreferences } from "@/store/preferences";
import { useTelemetry, useTelemetryEngine } from "@/telemetry/useTelemetry";

const CARD_VIEWS: Record<CardId, () => ReactNode> = {
  overview: () => <OverviewCard />,
  monitor: () => <MonitorCard />,
  gateway: () => <GatewayCard />,
  emulator: () => <EmulatorCard />,
  analyzer: () => <AnalyzerCard />,
  reference: () => <ReferenceCard />,
};

/** Keeps <html> in step with the theme and locale preferences. */
function useDocumentPreferences(): void {
  const theme = usePreferences((s) => s.theme);
  const locale = usePreferences((s) => s.locale);
  const { t } = useI18n();
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = locale;
    document.title = t.meta.title;
  }, [theme, locale, t.meta.title]);
}

export function App() {
  const { t } = useI18n();
  useTelemetryEngine();
  useDocumentPreferences();
  const { link } = useTelemetry();

  const cards = useMemo<DeckCard[]>(
    () => CARD_IDS.map((id) => ({ id, ...t.cards[id], render: CARD_VIEWS[id] })),
    [t.cards],
  );

  return <CardDeck cards={cards} topBar={<TopBar link={link} />} />;
}
