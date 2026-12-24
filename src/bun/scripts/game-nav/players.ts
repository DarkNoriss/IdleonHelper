// The Players screen of a character in play. One click on another character
// there switches to it at once, so click nothing on it but the arrows.

import type { Game, HsvMatcher, Point, Target } from "../../game/game";
import { logger } from "../../utils/logger";
import { navigateTo } from "./helpers";

const WHITE: HsvMatcher = {
  kind: "hsv",
  lower: { h: 0, s: 0, v: 1 },
  upper: { h: 192, s: 255, v: 255 },
};

/** Leads out to the main menu; it also says that the screen is open. */
export const PLAYERS_LEAVE: Target = {
  image: "ui/players/player_menu_and_cloudsave",
};
export const PLAYERS_PAGE_BACK: Target = {
  image: "ui/players/page_back",
  matcher: WHITE,
};
export const PLAYERS_PAGE_NEXT: Target = {
  image: "ui/players/page_next",
  matcher: WHITE,
};
/** Stands at the character in play. */
export const CURRENTLY_PLAYING: Target = {
  image: "ui/players/currently_playing",
};

/** Where "Currently_Playing!" stands, slot by slot: 3 columns, 2 rows. */
const SLOTS: readonly Point[] = [
  { x: 320, y: 195 },
  { x: 510, y: 195 },
  { x: 690, y: 195 },
  { x: 320, y: 330 },
  { x: 510, y: 330 },
  { x: 690, y: 330 },
];
const SLOT_TOLERANCE_PX = 20;

export const openPlayers = (game: Game): Promise<boolean> =>
  navigateTo(PLAYERS_LEAVE.image, "ui/players", undefined, game, "Players");

/** The slot, from 0, of a sighting of `CURRENTLY_PLAYING`; null when there is
 *  none at a slot. */
export const playingSlot = (
  sightings: readonly { point: Point }[]
): number | null => {
  for (const { point } of sightings) {
    const slot = SLOTS.findIndex(
      ({ x, y }) =>
        Math.abs(point.x - x) <= SLOT_TOLERANCE_PX &&
        Math.abs(point.y - y) <= SLOT_TOLERANCE_PX
    );
    if (slot !== -1) {
      logger.log(
        `players - currently_playing matched at (${point.x}, ${point.y}) - slot ${slot + 1}`
      );
      return slot;
    }
  }
  if (sightings.length > 0) {
    logger.log(
      `players - currently_playing matched but outside tolerance - ${JSON.stringify(sightings.map((s) => s.point))}`
    );
  }
  return null;
};
