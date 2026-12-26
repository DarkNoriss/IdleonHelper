// The numbers of the fake Game as its fonts would place them.

import type { Point, TextPlace } from "../../../../game/game";

export const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

/** How far from each letter the next one starts, as in `alchemy-text.ts`. */
const LEVEL_WIDTHS = [21, 16, 18, 18, 17, 18, 18, 16, 18, 18];
export const levelWidth = (letter: string) => LEVEL_WIDTHS[Number(letter)]!;
export const priceWidth = (letter: string) =>
  letter === "1" ? 8 : letter === "." ? 4 : letter === "Q" ? 10 : 9;
const HELD_WIDTHS: Record<string, number> = { "1": 6, ".": 4, e: 7 };
export const heldWidth = (letter: string) =>
  HELD_WIDTHS[letter] ?? ("MTQ".includes(letter) ? 9 : 8);
export const widthOf = (
  text: string,
  width: (letter: string) => number
): number => [...text].reduce((sum, letter) => sum + width(letter), 0);
export const leftWidth = (letter: string) => (letter === "1" ? 7 : 8);

export const line = (
  text: string,
  x: number,
  width: (letter: string) => number
): TextPlace[] => {
  let at = x;
  return [...text].map((letter) => {
    const place = {
      x: at + 1,
      width: width(letter) - 2,
      text: letter,
      nearest: letter,
      best: 0,
      nextBest: 99,
    };
    at += width(letter);
    return place;
  });
};

/** Which rows of a text on a bar are read, from its top. */
export const HELD_ROWS = [4, 8];
/** The text on a bar as its middle rows read: "B" as "6", and "7", "/" and "T"
 *  start further right in them. */
export const heldLine = (text: string, x: number): TextPlace[] =>
  line(text, x, heldWidth).map((place) => {
    const more = { "7": 2, "/": 1, T: 3 }[place.text!] ?? 0;
    return {
      ...place,
      x: place.x + more,
      width: place.width - more,
      text: place.text === "B" ? "6" : place.text,
    };
  });
/** The row below them: the foot of each "B". */
export const heldFeet = (text: string, x: number): TextPlace[] =>
  line(text, x, heldWidth)
    .filter((place) => place.text === "B")
    .map((place) => ({ ...place, width: 1 }));
