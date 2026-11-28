import { LayoutGrid } from "lucide-react";
import { useI18n } from "@/i18n";
import { cn } from "@/shared/lib/cn";
import type { DeckCard } from "./CardDeck";

const pad = (value: number) => String(value).padStart(2, "0");

/** Bottom navigation: one segment per card, filled up to the open one. */
export function DeckRail({
  cards,
  active,
  onPick,
  onGrid,
}: {
  cards: readonly DeckCard[];
  active: number;
  onPick: (index: number) => void;
  onGrid: () => void;
}) {
  const { t } = useI18n();
  return (
    <footer className="glass flex h-[var(--rail-h)] shrink-0 items-center gap-3 border-t border-line px-3 sm:px-4">
      <span className="tabular hidden font-mono text-[11px] text-ink-mute sm:inline">
        {pad(active + 1)} / {pad(cards.length)}
      </span>

      <nav
        aria-label={t.deck.grid}
        className="flex min-w-0 flex-1 items-stretch gap-1 overflow-x-auto"
      >
        {cards.map((card, index) => {
          const isActive = index === active;
          return (
            <button
              key={card.id}
              type="button"
              aria-current={isActive ? "page" : undefined}
              title={`${card.title} (${index + 1})`}
              onClick={() => onPick(index)}
              className={cn(
                "group flex min-w-16 flex-1 flex-col gap-1 rounded-md px-2 py-1 text-left transition-colors",
                isActive ? "text-ink" : "text-ink-mute hover:bg-hover hover:text-ink",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "h-0.5 w-full rounded-full transition-colors",
                  index <= active ? "bg-accent" : "bg-line-strong",
                  index < active && "opacity-40",
                )}
              />
              <span className="flex items-baseline gap-1.5 text-[11.5px] font-medium">
                <span className="font-mono text-[10px] text-ink-mute">{card.index}</span>
                <span className="truncate">{card.short}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={onGrid}
        title={`${t.deck.grid} (G)`}
        aria-label={t.deck.grid}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-line-strong text-ink-soft transition-colors hover:border-line-focus hover:text-ink"
      >
        <LayoutGrid className="h-4 w-4" />
      </button>
    </footer>
  );
}
