import { describe, expect, it } from "vitest";
import {
  canScrollHorizontally,
  FLIP_THRESHOLD_PX,
  gestureStep,
  isEditableTarget,
  keyToAction,
  slideDirection,
  targetIndex,
  wrapIndex,
} from "./deckNavigation";

const COUNT = 6;

describe("wrapIndex", () => {
  it("wraps both ways and survives an empty deck", () => {
    expect(wrapIndex(6, COUNT)).toBe(0);
    expect(wrapIndex(-1, COUNT)).toBe(5);
    expect(wrapIndex(-13, COUNT)).toBe(5);
    expect(wrapIndex(3, 0)).toBe(0);
  });
});

describe("slideDirection", () => {
  it("lets an explicit step win across the wrap", () => {
    expect(slideDirection(5, 0, COUNT, 1)).toBe(1);
    expect(slideDirection(0, 5, COUNT, -1)).toBe(-1);
  });

  it("takes the shorter way round otherwise", () => {
    expect(slideDirection(0, 2, COUNT)).toBe(1);
    expect(slideDirection(0, 5, COUNT)).toBe(-1);
    expect(slideDirection(1, 1, COUNT)).toBe(1);
  });
});

describe("keyToAction", () => {
  it("maps the deck shortcuts", () => {
    expect(keyToAction({ key: "ArrowRight" }, COUNT, false)).toEqual({ type: "step", by: 1 });
    expect(keyToAction({ key: "ArrowLeft" }, COUNT, false)).toEqual({ type: "step", by: -1 });
    expect(keyToAction({ key: "3" }, COUNT, false)).toEqual({ type: "jump", index: 2 });
    expect(keyToAction({ key: "Home" }, COUNT, false)).toEqual({ type: "first" });
    expect(keyToAction({ key: "End" }, COUNT, false)).toEqual({ type: "last" });
    expect(keyToAction({ key: "G" }, COUNT, false)).toEqual({ type: "toggleGrid" });
  });

  it("ignores modified keys, digits outside the deck and Escape with no grid", () => {
    expect(keyToAction({ key: "ArrowRight", ctrlKey: true }, COUNT, false)).toBeNull();
    expect(keyToAction({ key: "g", metaKey: true }, COUNT, false)).toBeNull();
    expect(keyToAction({ key: "7" }, COUNT, false)).toBeNull();
    expect(keyToAction({ key: "0" }, COUNT, false)).toBeNull();
    expect(keyToAction({ key: "Escape" }, COUNT, false)).toBeNull();
    expect(keyToAction({ key: "x" }, COUNT, false)).toBeNull();
  });

  it("closes the grid on Escape and stops flipping while it is open", () => {
    expect(keyToAction({ key: "Escape" }, COUNT, true)).toEqual({ type: "closeGrid" });
    expect(keyToAction({ key: "ArrowRight" }, COUNT, true)).toBeNull();
    expect(keyToAction({ key: "2" }, COUNT, true)).toEqual({ type: "jump", index: 1 });
  });
});

describe("targetIndex", () => {
  it("resolves each action", () => {
    expect(targetIndex({ type: "step", by: 1 }, 5, COUNT)).toBe(0);
    expect(targetIndex({ type: "step", by: -1 }, 0, COUNT)).toBe(5);
    expect(targetIndex({ type: "jump", index: 4 }, 0, COUNT)).toBe(4);
    expect(targetIndex({ type: "jump", index: 9 }, 0, COUNT)).toBeNull();
    expect(targetIndex({ type: "first" }, 3, COUNT)).toBe(0);
    expect(targetIndex({ type: "last" }, 3, COUNT)).toBe(5);
    expect(targetIndex({ type: "toggleGrid" }, 3, COUNT)).toBeNull();
  });
});

describe("gestures", () => {
  it("flips only on a long, mostly horizontal travel", () => {
    expect(gestureStep(FLIP_THRESHOLD_PX, 0)).toBe(1);
    expect(gestureStep(-FLIP_THRESHOLD_PX, 0)).toBe(-1);
    expect(gestureStep(FLIP_THRESHOLD_PX - 1, 0)).toBe(0);
    expect(gestureStep(100, 80)).toBe(0);
  });
});

describe("targets", () => {
  it("treats form fields as editable", () => {
    expect(isEditableTarget(document.createElement("input"))).toBe(true);
    expect(isEditableTarget(document.createElement("textarea"))).toBe(true);
    expect(isEditableTarget(document.createElement("button"))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  it("finds no horizontal scroller in a plain tree", () => {
    const child = document.createElement("span");
    document.body.append(child);
    expect(canScrollHorizontally(child, 50)).toBe(false);
    child.remove();
  });
});
