/**
 * Pure navigation rules for the card deck, kept apart from React so every
 * rule is unit-tested without rendering anything.
 */

export type Direction = -1 | 1;

export function wrapIndex(value: number, count: number): number {
  if (count <= 0) return 0;
  return ((Math.trunc(value) % count) + count) % count;
}

/**
 * Which way the deck slides when moving from `from` to `to`. An explicit step
 * (arrow key, wing button) wins, so wrapping from the last card to the first
 * still slides forward; otherwise the shorter way round decides.
 */
export function slideDirection(from: number, to: number, count: number, step?: number): Direction {
  if (step !== undefined && step !== 0) return step > 0 ? 1 : -1;
  if (count <= 0 || from === to) return 1;
  const forward = wrapIndex(to - from, count);
  return forward <= count / 2 ? 1 : -1;
}

export type DeckAction =
  | { type: "step"; by: Direction }
  | { type: "jump"; index: number }
  | { type: "first" }
  | { type: "last" }
  | { type: "toggleGrid" }
  | { type: "closeGrid" };

export interface KeyInput {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

/** Keyboard shortcuts; null for keys the deck does not own. */
export function keyToAction(input: KeyInput, count: number, gridOpen: boolean): DeckAction | null {
  if (input.ctrlKey || input.metaKey || input.altKey) return null;
  const key = input.key;

  if (key === "Escape") return gridOpen ? { type: "closeGrid" } : null;
  if (key.toLowerCase() === "g") return { type: "toggleGrid" };

  const digit = Number.parseInt(key, 10);
  if (/^\d$/.test(key) && digit >= 1 && digit <= count) return { type: "jump", index: digit - 1 };

  if (gridOpen) return null;
  if (key === "ArrowRight") return { type: "step", by: 1 };
  if (key === "ArrowLeft") return { type: "step", by: -1 };
  if (key === "Home") return { type: "first" };
  if (key === "End") return { type: "last" };
  return null;
}

/** Resolves an action to the card index it leads to. */
export function targetIndex(action: DeckAction, current: number, count: number): number | null {
  switch (action.type) {
    case "step":
      return wrapIndex(current + action.by, count);
    case "jump":
      return action.index < count ? action.index : null;
    case "first":
      return 0;
    case "last":
      return count - 1;
    default:
      return null;
  }
}

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** Typing in a field must never flip cards. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return EDITABLE_TAGS.has(target.tagName) || target.isContentEditable === true;
}

/** Elements that use the arrow keys themselves. */
export const ARROW_OWNER_SELECTOR =
  "[role='radiogroup'],[role='slider'],[role='listbox'],[role='tablist']";

/** Whether some ancestor of `target` can still scroll in the direction of `deltaX`. */
export function canScrollHorizontally(target: EventTarget | null, deltaX: number): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node) {
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflow = window.getComputedStyle(node).overflowX;
      if (overflow === "auto" || overflow === "scroll") {
        const right = deltaX > 0 && node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
        const left = deltaX < 0 && node.scrollLeft > 1;
        if (right || left) return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

/** Minimum horizontal travel, in px, before a wheel or swipe counts as a flip. */
export const FLIP_THRESHOLD_PX = 48;
/** How dominant the horizontal axis must be over the vertical one. */
export const AXIS_DOMINANCE = 1.5;

/** A horizontal gesture as a step: +1 to the next card, -1 back, 0 for neither. */
export function gestureStep(dx: number, dy: number, threshold = FLIP_THRESHOLD_PX): -1 | 0 | 1 {
  if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy) * AXIS_DOMINANCE) return 0;
  return dx > 0 ? 1 : -1;
}
