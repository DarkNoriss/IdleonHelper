// The bucks number on screen, "2.16e35" in the side panel over the Shakers
// (#349, ADR 0047). The Cook Script counts the bucks from the Save, its purchases and the
// Saffron's formula; this reads what the game holds. Soaks 7 and 8 showed the
// count short after a Saffron, and blind to income for a cloud-write interval.

import type { Game, ReadTextRequest, TextRead } from "../../../game/game";

const GLYPHS = "ui/map/world-7/sushi-station/bucks-text";

const glyph = (text: string, name: string) => ({
  text,
  image: `${GLYPHS}/${name}`,
});

/**
 * The bucks line's glyphs, cut from the soaks' SUSHI-tab Frames (2026-12-22):
 * the ten digits, the point and "e". Only e-notation was ever seen, so a
 * number shown another way (a unit, or bare) does not read.
 */
export const BUCKS_TEXT_GLYPHS = [
  glyph(".", "dot"),
  glyph("e", "letter_e"),
  ...Array.from({ length: 10 }, (_, d) => glyph(String(d), `digit_${d}`)),
];

/**
 * One readText on the bucks line: its glyphs sit on rows 91-110 (the region
 * starts a row above), right-aligned to x 943-944, so the region spans the
 * panel from right of the bill icon (x 790-794) to the border (x 952). Fill is
 * V >= 200: the text is about 253, the green panel and outline under 150.
 */
export const BUCKS_TEXT_REQUEST: ReadTextRequest = {
  region: { x: 800, y: 90, width: 151, height: 22 },
  glyphs: BUCKS_TEXT_GLYPHS,
  fillV: 200,
  accept: { maxDistance: 1, margin: 2 },
};

/**
 * The bucks the screen shows: `bucks` as written, and `step`, the third
 * significant digit's place. The game drops trailing zeros ("9.3e34", "3e34"
 * beside "2.16e35"), so every number is taken to three significant digits
 * (`guess`). Its rounding is unknown, so the bucks held are at least
 * `bucks - step` (`bucksAtLeast`).
 */
export type BucksShown = { bucks: number; step: number; text: string };

/** Significant digits the game shows, trailing zeros dropped (guess). */
const SHOWN_DIGITS = 3;

/** The bucks in a read of the bucks line, or null when it is not `<d>[.<d>]e<d>`. */
export const bucksOfText = (read: TextRead): BucksShown | null => {
  const match = /^(\d)(?:\.(\d+))?e(\d+)$/.exec(read.text);
  if (match === null) {
    return null;
  }
  const [, whole, decimals = "", exponent] = match;
  const power = Number(exponent);
  return {
    bucks:
      Number(`${whole}${decimals === "" ? "" : `.${decimals}`}`) * 10 ** power,
    step: 10 ** (power - Math.max(SHOWN_DIGITS - 1, decimals.length)),
    text: read.text,
  };
};

/** The least bucks a shown number proves: one step under it, as the game may round up. */
export const bucksAtLeast = (shown: BucksShown): number =>
  Math.max(0, shown.bucks - shown.step);

/** The bucks on screen now, or null when the line does not read. */
export const readBucks = async (
  game: Pick<Game, "readText">
): Promise<BucksShown | null> =>
  bucksOfText(await game.readText(BUCKS_TEXT_REQUEST));
