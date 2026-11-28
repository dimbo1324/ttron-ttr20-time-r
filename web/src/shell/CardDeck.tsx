import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  type WheelEvent,
} from "react";
import { useI18n } from "@/i18n";
import { cn } from "@/shared/lib/cn";
import { type CardId, usePreferences } from "@/store/preferences";
import { DeckRail } from "./DeckRail";
import {
  ARROW_OWNER_SELECTOR,
  canScrollHorizontally,
  type DeckAction,
  type Direction,
  gestureStep,
  isEditableTarget,
  keyToAction,
  slideDirection,
  targetIndex,
  wrapIndex,
} from "./deckNavigation";
import { GridOverlay } from "./GridOverlay";

export interface DeckCard {
  id: CardId;
  index: string;
  short: string;
  title: string;
  subtitle: string;
  description: string;
  render: () => ReactNode;
}

/** A wheel flick fires many events; one flip per gesture. */
export const WHEEL_COOLDOWN_MS = 480;

export function CardDeck({ cards, topBar }: { cards: readonly DeckCard[]; topBar: ReactNode }) {
  const { t } = useI18n();
  const cardId = usePreferences((s) => s.card);
  const setCard = usePreferences((s) => s.setCard);
  const gridOpen = usePreferences((s) => s.gridOpen);
  const setGridOpen = usePreferences((s) => s.setGridOpen);

  const count = cards.length;
  const active = Math.max(
    0,
    cards.findIndex((card) => card.id === cardId),
  );
  const [direction, setDirection] = useState<Direction>(1);
  const wheelLock = useRef(0);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  const goTo = useCallback(
    (index: number, step?: number) => {
      const next = wrapIndex(index, count);
      const card = cards[next];
      if (!card || next === active) return;
      setDirection(slideDirection(active, next, count, step));
      setCard(card.id);
    },
    [active, cards, count, setCard],
  );

  const dispatch = useCallback(
    (action: DeckAction) => {
      if (action.type === "toggleGrid") return setGridOpen(!gridOpen);
      if (action.type === "closeGrid") return setGridOpen(false);
      const index = targetIndex(action, active, count);
      if (index === null) return;
      if (action.type === "jump") setGridOpen(false);
      goTo(index, action.type === "step" ? action.by : undefined);
    },
    [active, count, goTo, gridOpen, setGridOpen],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditableTarget(event.target)) return;
      const action = keyToAction(event, count, gridOpen);
      if (!action) return;
      const ownsArrows =
        action.type === "step" &&
        event.target instanceof HTMLElement &&
        event.target.closest(ARROW_OWNER_SELECTOR) !== null;
      if (ownsArrows) return;
      event.preventDefault();
      dispatch(action);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [count, dispatch, gridOpen]);

  useEffect(() => {
    const card = cards[active];
    if (card && window.location.hash !== `#${card.id}`) {
      window.history.replaceState(null, "", `#${card.id}`);
    }
  }, [active, cards]);

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    const step = gestureStep(event.deltaX, event.deltaY);
    if (step === 0 || canScrollHorizontally(event.target, event.deltaX)) return;
    const now = performance.now();
    if (now - wheelLock.current < WHEEL_COOLDOWN_MS) return;
    wheelLock.current = now;
    goTo(active + step, step);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    swipeStart.current =
      event.pointerType === "touch" ? { x: event.clientX, y: event.clientY } : null;
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;
    // A finger moving left asks for the next card.
    const step = gestureStep(start.x - event.clientX, start.y - event.clientY);
    if (step !== 0) goTo(active + step, step);
  };

  const current = cards[active];
  const before = cards.slice(0, active);
  const after = cards.slice(active + 1);

  return (
    <div className="blueprint relative flex h-dvh w-full flex-col overflow-hidden bg-void text-ink">
      {topBar}

      <div
        className="relative flex min-h-0 flex-1 gap-2 px-2 py-2 sm:px-3"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        <Wing side="prev" label={t.deck.previous} onClick={() => goTo(active - 1, -1)} />
        <SpineStack cards={before} onPick={(id) => goTo(cards.findIndex((c) => c.id === id))} />

        <main
          aria-roledescription="carousel"
          aria-label={current?.title}
          className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl"
        >
          {current && (
            <section
              key={current.id}
              data-card={current.id}
              aria-roledescription="slide"
              aria-label={`${current.index} · ${current.title}`}
              className={cn(
                "absolute inset-0 flex flex-col overflow-hidden rounded-xl bg-canvas shadow-[var(--shadow-card)]",
                direction > 0 ? "deck-in-right" : "deck-in-left",
              )}
            >
              <header className="flex items-baseline gap-3 border-b border-line px-4 py-3 sm:px-5">
                <span className="font-mono text-[11px] text-ink-mute">{current.index}</span>
                <h1 className="text-[15px] font-semibold tracking-tight">{current.title}</h1>
                <p className="hidden truncate text-[12px] text-ink-mute sm:block">
                  {current.subtitle}
                </p>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">{current.render()}</div>
            </section>
          )}
        </main>

        <SpineStack cards={after} onPick={(id) => goTo(cards.findIndex((c) => c.id === id))} />
        <Wing side="next" label={t.deck.next} onClick={() => goTo(active + 1, 1)} />
      </div>

      <DeckRail
        cards={cards}
        active={active}
        onPick={(index) => goTo(index)}
        onGrid={() => setGridOpen(true)}
      />

      {gridOpen && (
        <GridOverlay
          cards={cards}
          active={active}
          onPick={(index) => {
            setGridOpen(false);
            goTo(index);
          }}
          onClose={() => setGridOpen(false)}
        />
      )}
    </div>
  );
}

function Wing({
  side,
  label,
  onClick,
}: {
  side: "prev" | "next";
  label: string;
  onClick: () => void;
}) {
  const Icon = side === "prev" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex w-7 shrink-0 items-center justify-center rounded-lg text-ink-mute transition-colors hover:bg-hover hover:text-ink md:hidden"
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}

/** Closed cards on either side of the open one, shown as vertical spines. */
function SpineStack({
  cards,
  onPick,
}: {
  cards: readonly DeckCard[];
  onPick: (id: CardId) => void;
}) {
  if (cards.length === 0) return null;
  return (
    <div className="hidden shrink-0 gap-1 md:flex">
      {cards.map((card) => (
        <button
          key={card.id}
          type="button"
          onClick={() => onPick(card.id)}
          title={card.title}
          className="group flex w-9 flex-col items-center gap-2 rounded-lg border border-line bg-surface/60 py-3 text-ink-mute transition-colors hover:border-line-strong hover:bg-surface hover:text-ink"
        >
          <span className="font-mono text-[10px]">{card.index}</span>
          <span className="text-[11px] font-medium tracking-wide [writing-mode:vertical-rl]">
            {card.short}
          </span>
        </button>
      ))}
    </div>
  );
}
