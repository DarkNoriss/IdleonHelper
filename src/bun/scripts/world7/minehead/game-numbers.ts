// The numbers in a Minehead game. Every glyph is cut from the game's own font
// pictures, a pixel being fill when its V is 255: in the HP's font only that
// leaves a gap between two digits. A glyph image is as high as the lines it is
// for, so all around the letter has to be dark as well.

import type { ReadTextRequest, TextGlyph, TextRead } from "../../../game/game";

const GLYPHS = "ui/map/world-7/minehead";
const FILL_V = 255;
const EXACT = { maxDistance: 0, margin: 1 };

const DIGITS = [..."0123456789"];
const UNITS = [..."KMBTQe"];

const NAMES: Record<string, string> = {
  ",": "comma",
  ".": "dot",
  "+": "plus",
  "%": "percent",
  m: "small_M",
};

const glyph = (font: string, text: string, suffix = ""): TextGlyph => {
  const kind = /\d/.test(text) ? "digit" : "letter";
  return {
    text,
    image: `${GLYPHS}/${font}/${NAMES[text] ?? `${kind}_${text}`}${suffix}`,
  };
};

const line = (
  glyphs: TextGlyph[],
  region: ReadTextRequest["region"]
): ReadTextRequest => ({ region, glyphs, fillV: FILL_V, accept: EXACT });

/** "10,975,726HP" at the right edge, behind a heart that does not read. The
 *  window cuts the "P" off a number of eight digits, so it reads up to the
 *  "H". */
export const HP_LINE = {
  // Holds up to ten letters, and the game shows no more
  centre: 890,
  request: line(
    [...DIGITS, ",", ".", ...UNITS, "H"].map((text) => glyph("hp", text)),
    { x: 796, y: 130, width: 164, height: 23 }
  ),
};

/** How far the letters of the Hit move from their line, each on its own. */
const HIT_SWING = 2;

/** "585,046DMG", with a smaller M than that of a million, which reads as "m".
 *  Its letters go up and down, the more the nearer the Hit is to
 *  the HP, so there is an image of each letter for every height. */
export const HIT_LINE = {
  centre: 435,
  request: line(
    [...DIGITS, ",", ".", ...UNITS, "D", "m", "G"].flatMap((text) =>
      Array.from({ length: 2 * HIT_SWING + 1 }, (_, down) =>
        glyph("hit", text, `_${down}`)
      )
    ),
    { x: 330, y: 67 - HIT_SWING, width: 200, height: 25 + 2 * HIT_SWING }
  ),
};

/** "2 USES LEFT" or "BUTTON BROKE". Its "O" is its "0" and reads as one. */
export const USES_LINE = {
  centre: 248,
  request: line(
    [...DIGITS, ..."USELFTBNRK"].map((text) => glyph("uses", text)),
    { x: 184, y: 61, width: 128, height: 12 }
  ),
};

/** "+10% DMG". Not seen live: the account had no additives (#539). */
export const ADDITIVE_LINE = {
  centre: 248,
  request: line(
    [...DIGITS, ",", "+", "%", "D", "M", "G"].map((text) =>
      glyph("additive", text)
    ),
    { x: 184, y: 85, width: 128, height: 14 }
  ),
};

/** "1.51x", what the Blue Crowns multiply the Hit by. */
export const CROWN_LINE = {
  request: line(
    [...DIGITS, ".", "x"].map((text) => glyph("crown", text)),
    { x: 712, y: 84, width: 64, height: 13 }
  ),
};

/** Letters have a pixel or two of room at their sides. */
const OFF_CENTRE = 3;

/** The text when it stands where the game centres it. A letter at either end
 *  that was covered, and so is not there at all, moves the middle. */
export const centredText = (
  { places, text }: Pick<TextRead, "places" | "text">,
  centre: number
): string | null => {
  const [first] = places;
  const last = places.at(-1);
  if (first === undefined || last === undefined) {
    return null;
  }
  const middle = (first.x + last.x + last.width) / 2;
  return Math.abs(middle - centre) <= OFF_CENTRE ? text : null;
};
