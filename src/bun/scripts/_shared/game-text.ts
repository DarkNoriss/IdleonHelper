// The game's two fonts of small text the Scripts read (ADR 0041). Every glyph
// is cut from the game's own font images (fonts 109 and 80) with the rule of
// `readText`: fill is V >= 200. On Frames the text matched them exactly, and
// some letters differ in a single pixel ("h" and "k"), so only an exact match
// is accepted.

import type { ReadTextRequest, Rect, TextGlyph } from "../../game/game";

const named = (dir: string, names: Record<string, string>): TextGlyph[] =>
  Object.entries(names).map(([name, text]) => ({
    text,
    image: `ui/text/${dir}/${name}`,
  }));

const each = (dir: string, prefix: string, texts: string): TextGlyph[] =>
  [...texts].map((text) => ({
    text,
    image: `ui/text/${dir}/${prefix}_${text}`,
  }));

const LOWER = "abcdefghijklmnopqrstuvwxyz";
const DIGITS = "0123456789";

const TITLE_GLYPHS: TextGlyph[] = [
  ...each("title", "upper", LOWER.toUpperCase()),
  ...each("title", "lower", LOWER),
  ...each("title", "digit", DIGITS),
  ...named("title", { apostrophe: "'", hyphen: "-", colon: ":", hash: "#" }),
];

const SMALL_GLYPHS: TextGlyph[] = [
  ...each("small", "digit", DIGITS),
  ...named("small", {
    upper_N: "N",
    upper_O: "O",
    upper_R: "R",
    upper_L: "L",
    upper_S: "S",
    // Drawn without a gap between them.
    upper_LE: "LE",
    upper_FT: "FT",
    colon: ":",
  }),
];

const EXACT = { maxDistance: 0, margin: 1 };
const FILL_V = 200;

/**
 * A line of the font of titles; `region` starts on the row above its capitals.
 * Without the tails of "g" and "y" (`capitals`) four rows less are read, for a
 * line with something right under it.
 */
export const titleText = (
  region: Omit<Rect, "height">,
  letters: "any" | "capitals" = "any"
): ReadTextRequest => ({
  region: { ...region, height: letters === "any" ? 14 : 10 },
  glyphs: TITLE_GLYPHS,
  fillV: FILL_V,
  accept: EXACT,
});

/** A "ROLLS LEFT: 9" line of the small font; `region` starts on the row above it. */
export const smallText = (region: Omit<Rect, "height">): ReadTextRequest => ({
  region: { ...region, height: 10 },
  glyphs: SMALL_GLYPHS,
  fillV: FILL_V,
  accept: EXACT,
});
