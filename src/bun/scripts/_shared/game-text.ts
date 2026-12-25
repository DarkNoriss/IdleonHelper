// The game's fonts of small text the Scripts read (ADR 0041). Every glyph
// is cut from the game's own font images (109, 80 and those named below) with
// the rule of `readText`: fill is V >= 200. On Frames the text matched them
// exactly, and some letters differ in a single pixel ("h" and "k"), so only an
// exact match is accepted.

import type {
  Point,
  ReadTextRequest,
  ReadTextsRequest,
  Rect,
  TextGlyph,
} from "../../game/game";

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

const NUMBER_GLYPHS: TextGlyph[] = [
  ...each("title", "digit", DIGITS),
  ...each("title", "upper", "BHKMQRT"),
  ...named("title", { lower_e: "e", period: ".", percent: "%", slash: "/" }),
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

const BOLD_GLYPHS: TextGlyph[] = [
  ...each("bold", "digit", DIGITS),
  ...each("bold", "upper", "ACEGHINPRSTUX"),
  ...named("bold", { colon: ":", comma: ",", slash: "/" }),
];

const LEVEL_GLYPHS: TextGlyph[] = [
  ...each("bold_tall", "digit", DIGITS),
  // Drawn without a gap between them.
  ...named("bold_tall", { level: "Lv." }),
];

// Font 472. Its "0" is its "O", and its "j" is an "i" with a tail.
const HEADING_GLYPHS: TextGlyph[] = [
  ...each("heading", "upper", LOWER.toUpperCase()),
  ...each("heading", "lower", LOWER.replace("j", "")),
  ...each("heading", "digit", "123456789"),
  ...named("heading", {
    apostrophe: "'",
    hyphen: "-",
    comma: ",",
    exclamation: "!",
  }),
];

// Font 80, cut whole with the outline; what is behind a letter is left out.
const COG_GLYPHS: TextGlyph[] = [
  ...each("cog", "digit", DIGITS),
  ...each("cog", "upper", "BKMT"),
  ...named("cog", { period: ".", percent: "%" }),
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

/** A "15.9Q/HR" or "1.12M%" of the font of titles; `region` starts on the top
 *  row of its digits. */
export const numberText = (region: Omit<Rect, "height">): ReadTextRequest => ({
  region: { ...region, height: 10 },
  glyphs: NUMBER_GLYPHS,
  fillV: FILL_V,
  accept: EXACT,
});

/** Letters of numbers printed on Cogs, each by the column where its fill
 *  starts; `y` is the row above the digits. */
export const cogLetters = (starts: readonly Point[]): ReadTextsRequest => ({
  regions: starts.map(({ x, y }) => ({ x, y, width: 1, height: 10 })),
  glyphs: COG_GLYPHS,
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

/** Of the bold lines on the Research clipboard: under it is the paper, V 211,
 *  and over it the darkest pixel of the text, 241. */
const BOLD_FILL_V = 235;

/**
 * A "CURRENT RESEARCH: 13,305,367 XP/HR" line in white or blue on the
 * Research clipboard (fonts 651 and 108, drawn a row lower than they are
 * made); `region` starts on the row above it.
 */
export const boldText = (region: Omit<Rect, "height">): ReadTextRequest => ({
  region: { ...region, height: 10 },
  glyphs: BOLD_GLYPHS,
  fillV: BOLD_FILL_V,
  accept: EXACT,
});

/**
 * A heading in white (font 472), such as the name of the selected Grid square;
 * `region` starts on the top row of its capitals. The tails are left out, as
 * lines may stand right under them. A "0" reads as "O" and a "j" as "i".
 */
export const headingText = (region: Omit<Rect, "height">): ReadTextRequest => ({
  region: { ...region, height: 11 },
  glyphs: HEADING_GLYPHS,
  fillV: FILL_V,
  accept: EXACT,
});

/**
 * The "Lv 1/2" of the selected Grid square, white, green or gold (fonts 319,
 * 323 and 324): the digits are the bold ones, and "Lv" reads as one "?".
 * `region` starts on the row above it.
 */
export const squareLevelText = (
  region: Omit<Rect, "height">
): ReadTextRequest => ({ ...boldText(region), fillV: FILL_V });

/** The "Lv. 68" of the bottom bar (font 108 as it is made); `region` starts
 *  on the row above it. */
export const levelText = (region: Omit<Rect, "height">): ReadTextRequest => ({
  region: { ...region, height: 11 },
  glyphs: LEVEL_GLYPHS,
  fillV: FILL_V,
  accept: EXACT,
});
