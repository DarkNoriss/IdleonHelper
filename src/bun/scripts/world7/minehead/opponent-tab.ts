// The Minehead screen outside a game: whether it is open, and which Opponent
// its Opponent tab shows. Measured on two Frames of the tab (#539).

import { opponentHp } from "@/shared/minehead/rules";
import { OPPONENTS } from "@/shared/minehead/tables";
import type { Game, Point, TextPlace } from "../../../game/game";
import { TIER_LABEL } from "../sushi-station/board-reader";
import { HP_LINE } from "./game-numbers";
import { type ShownNumber, shownNumber } from "./shown-number";

/** The X that closes the screen. */
export const CLOSE_POINT: Point = { x: 727, y: 62 };
/** Mr. Minehead's button, from the Sushi Station label beside it. */
export const BUTTON_FROM_LABEL: Point = { x: -82, y: -41 };

/** In the arms of the X, in the red of the game's picture of it. */
export const CLOSE_LOOK: readonly Point[] = [CLOSE_POINT];

/** Whether the screen is open, by its X. Before a click it must show. */
export const isScreenOpen = async (
  game: Pick<Game, "readSlots">
): Promise<boolean> => {
  const { slots } = await game.readSlots({
    positions: [...CLOSE_LOOK],
    label: TIER_LABEL,
    sample: { x: 0, y: 0 },
    region: { width: 1, height: 1, brightV: 255 },
  });
  return slots.every(
    ({ hsv: { h, s, v } }) => h === 0 && s === 255 && v === 255
  );
};

/** The HP stands at two heights, by the Opponent; the rows between and around
 *  are looked at too. */
export const TAB_HP_ROWS: readonly number[] = [
  312, 314, 313, 311, 315, 310, 316,
];
export const TAB_HP_REGION = { x: 200, width: 300, height: 23 };

/** How many times an Opponent's HP by the rules the one shown may be. The game
 *  can change a part of it, and two neighbours are far more apart. */
const FITS = 1.5;

/** The Opponent whose full HP is closest; null when none is close. */
export const opponentWithHp = (hp: number): number | null => {
  const off = OPPONENTS.map((_, i) => Math.abs(Math.log(hp / opponentHp(i))));
  const least = Math.min(...off);
  return least <= Math.log(FITS) ? off.indexOf(least) : null;
};

/** Where the game centres the number with the "H" behind it, and how far off
 *  that it may stand. */
const TAB_HP_CENTRE = 355;
const OFF_CENTRE = 4;

/** The HP in a line that begins with a heart, which does not read, and ends in
 *  "HP". The game can print letters so close that two of them touch and read as
 *  one unknown: what is left behind it is off the centre, and no HP. */
const hpOf = (places: readonly TextPlace[]): ShownNumber | null => {
  const end = places.findLastIndex(({ text }) => text === "H");
  const start = places.findLastIndex(({ text }, i) => text === null && i < end);
  const [first] = places.slice(start + 1);
  const last = places[end];
  if (
    first === undefined ||
    last === undefined ||
    Math.abs((first.x + last.x + last.width) / 2 - TAB_HP_CENTRE) > OFF_CENTRE
  ) {
    return null;
  }
  return shownNumber(
    places
      .slice(start + 1, end)
      .map(({ text }) => text)
      .join("")
  );
};

/** The HP on the tab; null when it does not read. */
export const readTabHp = async (
  game: Pick<Game, "readText">
): Promise<ShownNumber | null> => {
  for (const y of TAB_HP_ROWS) {
    const { places } = await game.readText({
      ...HP_LINE.request,
      region: { ...TAB_HP_REGION, y },
    });
    const hp = hpOf(places);
    if (hp !== null) {
      return hp;
    }
  }
  return null;
};

/** The Opponent on the tab by its index, told by its HP; null when it does not
 *  read or fits none. */
export const readTabOpponent = async (
  game: Pick<Game, "readText">
): Promise<number | null> => {
  const hp = await readTabHp(game);
  return hp === null ? null : opponentWithHp(hp.value);
};
