import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useI18n } from "@/i18n";
import { cn } from "@/shared/lib/cn";
import type { DeckCard } from "./CardDeck";

/** Every card at once, as a grid of tiles; G or Escape closes it. */
export function GridOverlay({
  cards,
  active,
  onPick,
  onClose,
}: {
  cards: readonly DeckCard[];
  active: number;
  onPick: (index: number) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialog.current?.querySelector<HTMLButtonElement>("[aria-current='true']")?.focus();
  }, []);

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={t.deck.grid}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label={t.deck.closeGrid}
        onClick={onClose}
        className="fixed inset-0 bg-void/70 backdrop-blur-sm"
      />
      <div className="rise-in relative w-full max-w-4xl rounded-2xl border border-line-strong bg-canvas p-5 shadow-[var(--shadow-pop)]">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[15px] font-semibold">{t.deck.grid}</h2>
            <p className="mt-0.5 font-mono text-[11px] text-ink-mute">{t.deck.gridHint}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.deck.closeGrid}
            className="grid h-8 w-8 place-items-center rounded-md border border-line-strong text-ink-soft hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card, index) => {
            const isActive = index === active;
            return (
              <button
                key={card.id}
                type="button"
                aria-current={isActive ? "true" : undefined}
                onClick={() => onPick(index)}
                className={cn(
                  "flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors",
                  isActive
                    ? "border-accent-line bg-accent-soft"
                    : "border-line bg-surface hover:border-line-strong",
                )}
              >
                <span className="flex w-full items-center justify-between font-mono text-[11px] text-ink-mute">
                  {card.index}
                  {isActive && <span className="text-accent">{t.deck.current}</span>}
                </span>
                <span className="mt-1.5 text-[13.5px] font-semibold">{card.title}</span>
                <span className="mt-1 text-[12px] leading-relaxed text-ink-mute">
                  {card.description}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
