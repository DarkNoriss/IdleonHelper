// The game's main menu: its places, its pages and Play, for Cloudsave and for
// the Game restart (#461). A character's place is its index in the account's
// list of names, six to a page. The points were captured with
// `general.debug.findCloudsaveCoords`; run it again if the layout shifts.
//
// These send what they say and read nothing back.

import type { Game, HsvMatcher, Point, Target } from "../../game/game";

export const PLACES_PER_PAGE = 6;
/** Between two arrows: clicks sent close together can merge into one
 *  (docs/game-input.md; the time is a guess). */
export const PAGE_TURN_MS = 500;

const PAGE_BACK: Point = { x: 817, y: 539 };
const PAGE_NEXT: Point = { x: 918, y: 538 };
const PLAY: Point = { x: 910, y: 423 };

/** The feet of the characters on a page, left to right. */
const FEET: readonly Point[] = [
  { x: 68, y: 459 },
  { x: 194, y: 459 },
  { x: 320, y: 459 },
  { x: 446, y: 459 },
  { x: 572, y: 459 },
  { x: 698, y: 459 },
];
const FEET_TOLERANCE_PX = 20;

const PLAY_MATCHER: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 128 },
  upper: { h: 192, s: 255, v: 255 },
};
const FEET_MATCHER: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 1 },
  upper: { h: 192, s: 255, v: 255 },
};

/** On the main menu only. */
export const MAIN_MENU_PLAY: Target = {
  image: "main-menu/play",
  matcher: PLAY_MATCHER,
};

/**
 * Under every character but the picked one (all 134 Frames of the cold start of
 * #458). That an empty place has none is a guess: no Frame of one was seen.
 */
const MAIN_MENU_FEET: Target = {
  image: "main-menu/player_feet",
  matcher: FEET_MATCHER,
};

/** Where a character stands, from its index in the list of names. */
export const pageOf = (index: number): number =>
  Math.floor(index / PLACES_PER_PAGE);
export const slotOf = (index: number): number => index % PLACES_PER_PAGE;

/** What the main menu shows: the slots that can be picked, so not the picked
 *  one. Null when it is not the main menu. */
export const lookAtMainMenu = async (
  game: Pick<Game, "look">
): Promise<{ pickable: ReadonlySet<number> } | null> => {
  const seen = await game.look({ play: MAIN_MENU_PLAY, feet: MAIN_MENU_FEET });
  if (seen.play.length === 0) {
    return null;
  }
  const isAt = (at: Point) =>
    seen.feet.some(
      ({ point }) =>
        Math.abs(point.x - at.x) <= FEET_TOLERANCE_PX &&
        Math.abs(point.y - at.y) <= FEET_TOLERANCE_PX
    );
  return {
    pickable: new Set(FEET.flatMap((at, slot) => (isAt(at) ? [slot] : []))),
  };
};

/** A page further; nothing on the last one. It clears the pick. */
export const pageNext = (game: Pick<Game, "click">): Promise<void> =>
  game.click(PAGE_NEXT);

/** A page back, which clears the pick; nothing on the first page. */
export const pageBack = (game: Pick<Game, "click">): Promise<void> =>
  game.click(PAGE_BACK);

/** Picks the character at that slot of the page, from 0. A second click on the
 *  picked one presses Play (game code). */
export const clickSlot = (
  game: Pick<Game, "click">,
  slot: number
): Promise<void> => {
  const feet = FEET[slot];
  if (!feet) {
    throw new Error(`the main menu has no slot ${slot}`);
  }
  return game.click(feet);
};

/** Nothing happens while nobody is picked (game code). */
export const clickPlay = (game: Pick<Game, "click">): Promise<void> =>
  game.click(PLAY);
