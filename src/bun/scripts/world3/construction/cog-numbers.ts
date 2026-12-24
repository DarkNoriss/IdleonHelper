// What is printed on a Cog on a Spare place, held against what the Save gives
// for it: the proof a Cog needs before it is trashed (ADR 0065).
//
// The number lies over the Cog's picture, whose bright parts run into it. So it
// is not read as a line: each letter that must be there is looked for where it
// must stand, and that no letter stands before the first.
//
// The letters stand at one of two spacings. The game keeps the spacing on the
// font itself: the world map sets it to -1 for the amounts of its Royal
// resources and never sets it back, so after that the numbers on Cogs are
// tighter too, until another screen resets it (game code; both seen live).

import {
  SPARE_PAGE,
  sparePage,
} from "../../../../shared/construction/cog-drags";
import {
  type RuleCog,
  SPARE_FROM,
} from "../../../../shared/construction/rules";
import { gameNumber } from "../../../../shared/construction/totals";
import type { Game, Point } from "../../../game/game";
import { cogLetters } from "../../_shared/game-text";
import type { SparePicture } from "./construction-screen";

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
/** The game's own widths of font 80; 8 for the rest. */
const WIDTHS: Readonly<Record<string, number>> = {
  "1": 6,
  ".": 4,
  "%": 7,
  M: 9,
  T: 9,
};
const WIDTH = 8;
const widthOf = (letter: string): number => WIDTHS[letter] ?? WIDTH;

/** What the game adds to each letter's width: no other value is ever set. */
export type LetterSpacing = 0 | -1;
const SPACINGS: readonly LetterSpacing[] = [0, -1];

export type LetterAt = { letter: string; x: number };

/** Each letter of a number that ends at `right`, by its first bright column. */
export const lettersOf = (
  number: string,
  right: number,
  spacing: LetterSpacing = 0
): LetterAt[] => {
  let end = right;
  return [...number]
    .reverse()
    .map((letter) => {
      const start = end - widthOf(letter);
      end = start - spacing;
      return { letter, x: start + 1 };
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

export type PlacedNumber = { place: number; number: string };

/** Every place of a letter that tells whether this number is printed: of its
 *  own letters at both spacings, and of one before its first. */
const letterPlaces = ({ place, number }: PlacedNumber): Point[] => {
  const { right, y } = numberCorner(place);
  return SPACINGS.flatMap((spacing) => {
    const letters = lettersOf(number, right, spacing);
    return [
      ...letters.map(({ x }) => x),
      ...placesBefore(letters[0]!.x).map(({ x }) => x),
    ];
  }).flatMap((x) => (x < 0 ? [] : [{ x, y }]));
};

const keyOf = ({ x, y }: Point): string => `${x} ${y}`;

/** Whether each of these numbers, and no other, is printed on the Cog on its
 *  Spare place, all read off one Frame. Their page must show. */
export const readNumbers = async (
  game: Pick<Game, "readTexts">,
  numbers: readonly PlacedNumber[]
): Promise<{ printed: boolean[]; frame?: string }> => {
  const places = new Map(
    numbers
      .filter(({ place }) => sparePage(place) !== null)
      .flatMap(letterPlaces)
      .map((at) => [keyOf(at), at])
  );
  const { texts, frame } = await game.readTexts(
    cogLetters([...places.values()])
  );
  const letters = new Map([...places.keys()].map((key, i) => [key, texts[i]!]));
  return {
    printed: numbers.map((one) =>
      isPrinted(one, (at) => letters.get(keyOf(at)) ?? "")
    ),
    frame,
  };
};

/** The rule: every letter of the number stands where it must, all at one
 *  spacing, and none before the first. */
const isPrinted = (
  { place, number }: PlacedNumber,
  letterAt: (at: Point) => string
): boolean => {
  if (sparePage(place) === null) {
    return false;
  }
  const { right, y } = numberCorner(place);
  const letters = SPACINGS.map((spacing) =>
    lettersOf(number, right, spacing)
  ).find((at) => at.every(({ letter, x }) => letterAt({ x, y }) === letter));
  return (
    letters !== undefined &&
    // "133K" ends like "33K".
    !placesBefore(letters[0]!.x).some(({ x, width }) => {
      const before = letterAt({ x, y });
      return before !== "?" && before !== "" && widthOf(before) === width;
    })
  );
};

/** Where a letter of each width would start before this one. At both spacings,
 *  as a number of one letter reads at either. */
const placesBefore = (first: number): { x: number; width: number }[] =>
  [...new Set([WIDTH, ...Object.values(WIDTHS)])].flatMap((width) =>
    SPACINGS.map((spacing) => ({ x: first - width - spacing, width }))
  );

// ── Small cogs ──────────────────────────────────────────────────────────────

/** Every Small cog prints a 0. Its picture tells all: the shape goes by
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

/** Whether this is the picture of this very Small cog. */
export const isSmallCog = (
  { mask, colour }: SparePicture,
  { name }: RuleCog
): boolean => {
  const known = SMALL_COGS[name];
  return known !== undefined && mask === known.mask && colour === known.colour;
};
