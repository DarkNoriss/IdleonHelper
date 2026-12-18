import type { Hsv, HsvMatcher, Point, Rect } from "../../../game/game";

export const ALCHEMY_PATH = "ui/map/world-2/alchemy";

export const ALCHEMY_TAB = `${ALCHEMY_PATH}/alchemy_tab`;
export const ALCHEMY_EXIT = `${ALCHEMY_PATH}/exit`;
export const ALCHEMY_BREWING_TAB = `${ALCHEMY_PATH}/brewing`;
export const ALCHEMY_BREWING_OFF = `${ALCHEMY_PATH}/brewing_off`;
export const ALCHEMY_BREWING_BG = `${ALCHEMY_PATH}/brewing_bg`;
export const ALCHEMY_ARROW_UP = `${ALCHEMY_PATH}/arrow_up`;
export const ALCHEMY_ARROW_DOWN = `${ALCHEMY_PATH}/arrow_down`;
export const ALCHEMY_UPGRADE_BUTTON = `${ALCHEMY_PATH}/upgrade`;

// Bubble search HSV bounds (stricter V floor - bubble silhouettes are bright).
export const ALCHEMY_HSV_LOWER: Hsv = { h: 0, s: 0, v: 128 };
export const ALCHEMY_HSV_UPPER: Hsv = { h: 192, s: 255, v: 255 };
export const ALCHEMY_BUBBLE_MATCHER: HsvMatcher = {
  kind: "hsv",
  lower: ALCHEMY_HSV_LOWER,
  upper: ALCHEMY_HSV_UPPER,
};

// UI element HSV bounds (looser V floor - preserves thin/dim shape details like
// arrow outlines and the Upgrade button).
export const ALCHEMY_UI_HSV_LOWER: Hsv = { h: 0, s: 0, v: 1 };
export const ALCHEMY_UI_HSV_UPPER: Hsv = { h: 192, s: 255, v: 255 };
export const ALCHEMY_UI_MATCHER: HsvMatcher = {
  kind: "hsv",
  lower: ALCHEMY_UI_HSV_LOWER,
  upper: ALCHEMY_UI_HSV_UPPER,
};

export const ALCHEMY_CLICKS_PER_BUBBLE = 100;
export const ALCHEMY_PAGES_PER_COLUMN = 8;
export const ALCHEMY_MAX_SCROLLS = ALCHEMY_PAGES_PER_COLUMN - 1;

// Delay between popup-dismiss (Escape) and the next action. Gives the game UI
// a beat to fully close the popup before we search for the next bubble.
export const ALCHEMY_POPUP_DISMISS_DELAY_MS = 300;

// Delay after a page transition (reset or scroll-up) before matching bubbles
// again. Bubbles animate into position on page change, and matching against an
// in-flight animation produces wrong Points or misses entirely.
export const ALCHEMY_PAGE_SETTLE_DELAY_MS = 1000;

export type CauldronKey = "power" | "quicc" | "highIq" | "kazam";

export const CAULDRON_ORDER: readonly CauldronKey[] = [
  "power",
  "quicc",
  "highIq",
  "kazam",
] as const;

// Per-cauldron x-range regions for bubble looks. Bubble silhouettes can look
// identical across cauldrons (e.g. EXP-style bubbles in kazam vs damage
// bubbles in power), so each look is constrained to the owning column's
// x-band to prevent cross-column false matches. Columns run the full window
// height (the old "no bottom bound" offset, as the backendCommand shim
// converted it).
const FULL_HEIGHT = 100_000;
const column = (left: number, right: number): Rect => ({
  x: left,
  y: 0,
  width: right - left,
  height: FULL_HEIGHT,
});
export const CAULDRON_REGIONS: Record<CauldronKey, Rect> = {
  power: column(0, 200),
  quicc: column(200, 385),
  highIq: column(385, 570),
  kazam: column(570, 765),
};

// Runtime-detected per-cauldron up-arrow positions. Populated AFTER
// reset-to-page-1 when every cauldron has its up-arrow visible (down-arrow is
// hidden on page-1 columns, so up is the reliable anchor).
export type CauldronUpArrows = Record<CauldronKey, Point>;
