// The fuel number on screen, "Fuel: 28.4B" under the Cook cost (#257, #293,
// ADR 0041). The fuel clock counts it from formulas; this reads what the game
// holds. Soaks 5 and 6 showed the clock off by up to two Cooks where a Cycle
// starts and running 1-3 % ahead inside a fill, and each miss came from that.

import type { Game, ReadTextRequest, TextRead } from "../../../game/game";

const GLYPHS = "ui/map/world-7/sushi-station/fuel-text";

const glyph = (text: string, name: string) => ({
  text,
  image: `${GLYPHS}/${name}`,
});

/**
 * The fuel line's glyphs, cut from soak 6's Frames (2026-12-21): the label,
 * the ten digits, the point and "B". Other units ("K", "M", "T") were never
 * seen, so a fuel shown with one does not read.
 */
export const FUEL_TEXT_GLYPHS = [
  glyph("F", "letter_F"),
  glyph("u", "letter_u"),
  glyph("e", "letter_e"),
  glyph("l", "letter_l"),
  glyph(":", "colon"),
  glyph(".", "dot"),
  glyph("B", "letter_B"),
  ...Array.from({ length: 10 }, (_, d) => glyph(String(d), `digit_${d}`)),
];

/**
 * One readText on the fuel line: its glyphs sit on rows 210-218 (the region
 * starts a row above) between x 812 and 897, centred, so the region spans the
 * panel's width between the bar's sushi and the Cook button. Fill is V >= 200:
 * the text is about 255, the panel under 185 and the outline under 120. On
 * soak 6's Frames every glyph matched at distance 0 and the next best was 2
 * or more worse ("F" against "B"), so a place reads at distance 1 at most.
 */
export const FUEL_TEXT_REQUEST: ReadTextRequest = {
  region: { x: 802, y: 209, width: 110, height: 11 },
  glyphs: FUEL_TEXT_GLYPHS,
  fillV: 200,
  accept: { maxDistance: 1, margin: 2 },
};

/** The flame after the number: a place no glyph matches, this wide or wider. */
const FLAME_MIN_WIDTH = 9;

/** What each unit shown after the number multiplies it by; "" is a bare number (guess). */
const UNITS: Record<string, number> = { "": 1, B: 1e9 };

/**
 * The fuel the screen shows: `fuel` as written, and `step`, its last digit's
 * place (0.1B for "28.4B", 1B for "39B"). The game's rounding is unknown, so
 * the fuel held is at least `fuel - step` (`fuelAtLeast`).
 */
export type FuelShown = { fuel: number; step: number; text: string };

/**
 * The fuel in a read of the fuel line, or null when it does not read as
 * "Fuel:", a number, a known unit and the flame.
 */
export const fuelOfText = (read: TextRead): FuelShown | null => {
  const match = /^Fuel:(\d+)(?:\.(\d+))?([A-Z]?)\?$/.exec(read.text);
  const flame = read.places.at(-1);
  if (match === null || flame === undefined || flame.width < FLAME_MIN_WIDTH) {
    return null;
  }
  const [, whole, decimals = "", unit = ""] = match;
  const scale = UNITS[unit];
  if (scale === undefined) {
    return null;
  }
  return {
    fuel: Number(`${whole}${decimals === "" ? "" : `.${decimals}`}`) * scale,
    step: 10 ** -decimals.length * scale,
    text: read.text.slice("Fuel:".length, -1),
  };
};

/** The least fuel a shown number proves: one step under it, as the game may round up. */
export const fuelAtLeast = (shown: FuelShown): number =>
  Math.max(0, shown.fuel - shown.step);

/** The fuel on screen now, or null when the line does not read. */
export const readFuel = async (
  game: Pick<Game, "readText">
): Promise<FuelShown | null> =>
  fuelOfText(await game.readText(FUEL_TEXT_REQUEST));
