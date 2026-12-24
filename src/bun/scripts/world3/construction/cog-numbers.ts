// What is printed on a Cog on a Spare place, held against what the Save gives
// for it: the proof a Cog needs before it is trashed (ADR 0065).
//
// The number lies over the Cog's picture, whose bright parts run into it. So it
// is not read as a line: each letter that must be there is looked for where it
// must stand, and that no letter stands before the first.

import {
  SPARE_PAGE,
  sparePage,
} from "../../../../shared/construction/cog-drags";
import {
  type RuleCog,
  SPARE_FROM,
} from "../../../../shared/construction/rules";
import { gameNumber } from "../../../../shared/construction/totals";
import type { Game } from "../../../game/game";
import { cogLetter } from "../../_shared/game-text";
import { TIER_LABEL } from "../../world7/sushi-station/board-reader";

/** The modes of the display switch that print a number. */
export const NUMBER_MODES = ["buildRate", "flaggyRate", "exp"] as const;
export type NumberMode = (typeof NUMBER_MODES)[number];

/** What the game prints on a Cog on a Spare place, where nothing boosts it. */
export const spareNumber = ({ own }: RuleCog, mode: NumberMode): string =>
  mode === "exp" ? `${gameNumber(own.boardExp)}%` : gameNumber(own[mode]);

const STEP = 47;
const SPARE_COLUMNS = 3;
/** Where the number of the first Spare place ends, and the row above it. */
const NUMBER = { right: 40, y: 136 } as const;
/** How far the next letter is; 8 for the rest. */
const WIDTHS: Readonly<Record<string, number>> = {
  "1": 6,
  ".": 4,
  "%": 7,
  M: 9,
  T: 9,
};
const WIDTH = 8;
const widthOf = (letter: string): number => WIDTHS[letter] ?? WIDTH;

export type LetterAt = { letter: string; x: number };

/** Each letter of a number that ends at `right`, by its first bright column. */
export const lettersOf = (number: string, right: number): LetterAt[] => {
  let end = right;
  return [...number]
    .reverse()
    .map((letter) => {
      end -= widthOf(letter);
      return { letter, x: end + 1 };
    })
    .reverse();
};

export const numberCorner = (place: number): { right: number; y: number } => {
  const i = (place - SPARE_FROM) % SPARE_PAGE;
  return {
    right: NUMBER.right + STEP * (i % SPARE_COLUMNS),
    y: NUMBER.y + STEP * Math.floor(i / SPARE_COLUMNS),
  };
};

/** Whether exactly this number is printed on the Cog on a Spare place, whose
 *  page must show. */
export const isPrinted = async (
  game: Pick<Game, "readText">,
  place: number,
  number: string
): Promise<boolean> => {
  if (sparePage(place) === null) {
    return false;
  }
  const { right, y } = numberCorner(place);
  const letterAt = async (x: number): Promise<string> =>
    x < 0 ? "" : (await game.readText(cogLetter(x, y))).text;
  const letters = lettersOf(number, right);
  for (const { letter, x } of letters) {
    if ((await letterAt(x)) !== letter) {
      return false;
    }
  }
  // "133K" ends like "33K".
  const first = letters[0]!.x;
  for (const width of new Set([WIDTH, ...Object.values(WIDTHS)])) {
    const before = await letterAt(first - width);
    if (before !== "?" && before !== "" && widthOf(before) === width) {
      return false;
    }
  }
  return true;
};

// ── Small cogs ──────────────────────────────────────────────────────────────

/** Nothing is printed on a Small cog. Its picture tells all: the shape goes by
 *  its number, the colour by its rate and number. Those seen on real Frames. */
const SMALL_COGS: Readonly<Record<string, { mask: number; colour: string }>> = {
  CogSm_0: { mask: 1088018787, colour: "1,181,144" },
  CogSm_1: { mask: -546796951, colour: "1,181,144" },
  CogSm_2: { mask: -546796951, colour: "3,147,232" },
  CogSm_6: { mask: 1516818212, colour: "3,147,232" },
  CogSma1: { mask: -546796951, colour: "108,97,126" },
  CogSma2: { mask: -546796951, colour: "101,62,213" },
  CogSma3: { mask: 1281504705, colour: "101,62,213" },
  CogSma4: { mask: -1313335483, colour: "101,62,213" },
  CogSmb0: { mask: 1088018787, colour: "15,131,123" },
  CogSmb1: { mask: -546796951, colour: "15,131,123" },
  CogSmb3: { mask: 1281504705, colour: "20,116,203" },
};

export const isSmallCogKnown = ({ name }: RuleCog): boolean =>
  Object.hasOwn(SMALL_COGS, name);

/** Whether this very Small cog lies on a Spare place, whose page must show. */
export const isSmallCog = async (
  game: Pick<Game, "readSlots">,
  place: number,
  { name }: RuleCog
): Promise<boolean> => {
  const { right, y } = numberCorner(place);
  const { slots } = await game.readSlots({
    positions: [{ x: right - 17, y: y - 12 }],
    label: TIER_LABEL,
    sample: { x: -9, y: 12 },
    region: { width: 34, height: 24, brightV: 150 },
  });
  const { mask, hsv } = slots[0]!;
  const known = SMALL_COGS[name];
  return (
    known !== undefined &&
    mask === known.mask &&
    `${hsv.h},${hsv.s},${hsv.v}` === known.colour
  );
};
