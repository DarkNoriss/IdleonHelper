// The numbers on the Alchemy screen. Every glyph is cut from the game's own
// font pictures: those of prices from fonts 33 (white) and 74 (red), those of
// levels from 247 to 250, one for each cauldron. The fonts of a set have the
// same shapes, so one mask fits all of them: 255 is bright in each, 0 dark in
// each, and what differs or is see-through is ignored.
//
// The read also checks where each letter stands. A number with a letter covered
// or cut off then does not read, instead of reading as a shorter one.

import type {
  Game,
  Point,
  Rect,
  TextGlyph,
  TextPlace,
} from "../../../game/game";

const GLYPHS = "ui/map/world-2/alchemy";
const FILL_V = 200;
const EXACT = { maxDistance: 0, margin: 1 };

/** A set of glyphs with how far from each letter the next one starts. */
type Font = {
  glyphs: TextGlyph[];
  height: number;
  advance: Readonly<Record<string, readonly number[]>>;
  /** The first bright column in a letter's cell, where it is not 1. */
  lead: Readonly<Record<string, number>>;
};

const NAMES: Record<string, string> = {
  "/": "slash",
  ".": "period",
  e: "lower_e",
};

const fontOf = (
  dir: string,
  height: number,
  advance: Font["advance"],
  lead: Font["lead"] = {}
): Font => ({
  height,
  advance,
  lead,
  glyphs: Object.keys(advance).map((text) => ({
    text,
    image: `${dir}/${NAMES[text] ?? `${/\d/.test(text) ? "digit" : "upper"}_${text}`}`,
  })),
});

const evenly = (letters: string, width: number) =>
  Object.fromEntries([...letters].map((letter) => [letter, [width]]));

const PRICE_FONT = fontOf(`${GLYPHS}/price`, 12, {
  ...evenly("023456789/KMBe", 9),
  "1": [8],
  ".": [4],
  // Narrower in red.
  T: [9, 10],
  Q: [10],
});

/** Without its last rows, over which a long price is drawn. */
const LEVEL_FONT = fontOf(`${GLYPHS}/level`, 20, {
  ...evenly("235689", 18),
  "0": [21],
  "1": [16],
  "4": [17],
  "7": [16],
});

/** Font 109, of which the digits are those of titles. */
const LEFT_FONT = fontOf("ui/text/title", 10, {
  ...evenly("02356789", 8),
  "1": [7],
  "4": [8],
});

/**
 * Font 80, on the bars of cauldrons and liquids and above those of Boosts. The
 * shine of a bar is as bright as the letters. Only the rows 4 to 7 of a letter
 * stand on its dark middle, so only those are read, at a brightness no bar has
 * there. "B" and "6" are the same in them: both read
 * as "6", and the row below tells them apart.
 *
 * The letters stand a column closer than the font says. Seen on a Frame of a
 * liquid's panel: 0, 2, 3, 4, 7, 8, 9, 1, "/", ".", "K" and "M". The others are
 * a guess by the same rule.
 */
const HELD_FONT = fontOf(
  `${GLYPHS}/held`,
  4,
  {
    ...evenly("023456789/K", 7),
    ...evenly("MTQ", 8),
    "1": [5],
    ".": [3],
    e: [6],
  },
  { "7": 3, "/": 2, T: 4 }
);
const HELD_FILL_V = 250;
const HELD_ROWS = 4;
/** Where "B" is bright and "6" has its black outline. */
const B_FOOT = 8;

type Line = {
  font: Font;
  /** The top row of the letters' cells, and the columns read. */
  y: number;
  from: number;
  to: number;
  /** Where the text starts, or the middle it is centred on. A centred text with
   *  a letter missing stands beside its middle, so what follows it is none. */
  start?: number;
  centre?: number;
  /** Another picture is drawn from this column on. */
  othersFrom?: number;
  fillV?: number;
};

type LineRead = {
  text: string;
  /** With "?" for each place that does not read. */
  shown: string;
  places: TextPlace[];
  /** Whether nothing that does not read follows: it may be a letter. */
  ended: boolean;
  /** The column where a next letter's cell would start. */
  next: number;
};

/** The letters of a line up to one that does not read, with nothing missing
 *  between them; null when that cannot be told. */
const readLine = async (
  game: Pick<Game, "readText">,
  { font, y, from, to, start, centre, othersFrom, fillV = FILL_V }: Line
): Promise<LineRead | null> => {
  const { text: shown, places: all } = await game.readText({
    region: { x: from, y, width: to - from, height: font.height },
    glyphs: font.glyphs,
    fillV,
    accept: EXACT,
  });
  const end = all.findIndex(({ text }) => text === null);
  const places = end === -1 ? all : all.slice(0, end);
  const [first, last] = [places[0], places.at(-1)];
  if (!first || !last) {
    return null;
  }
  const advances = ({ text }: TextPlace): readonly number[] =>
    font.advance[text!]!;
  const cellOf = ({ x, text }: TextPlace) => x - (font.lead[text!] ?? 1);
  // As wide as two when something bright runs into it.
  const isAlone = (place: TextPlace) =>
    place.width < Math.max(...advances(place));
  const isWhole = places
    .slice(0, -1)
    .every(
      (place, i) =>
        isAlone(place) &&
        advances(place).includes(cellOf(places[i + 1]!) - cellOf(place))
    );
  const x = cellOf(first);
  const next = cellOf(last) + Math.max(...advances(last));
  const stands =
    start === undefined ? Math.abs((x + next) / 2 - centre!) <= 1 : x === start;
  if (!isWhole || !stands) {
    return null;
  }
  // What does not read is no letter when one more would have ended before it.
  const widest = Math.max(...Object.values(font.advance).flat());
  const isOther =
    othersFrom !== undefined &&
    end !== -1 &&
    all[end]!.x >= othersFrom &&
    next + widest <= othersFrom;
  return {
    text: places.map(({ text }) => text).join(""),
    shown,
    places,
    ended: isAlone(last) && (centre !== undefined || end === -1 || isOther),
    next,
  };
};

const NUMBER = /^\d+$/;

const wholeNumber = (line: LineRead | null): number | null =>
  line?.ended && NUMBER.test(line.text) ? Number(line.text) : null;

/** A level, up to six digits. */
export const readLevelText = async (
  game: Pick<Game, "readText">,
  { centre, y }: { centre: number; y: number }
): Promise<number | null> => {
  const line = await readLine(game, {
    font: LEVEL_FONT,
    y,
    from: centre - 63,
    to: centre + 60,
    centre,
  });
  return wholeNumber(line);
};

/** The digits of font 33 as white on black. Their middle is 4 columns from the
 *  start of the cell. */
const COUNT_MIDDLE = 4;
const COUNT_DIGIT = {
  matcher: {
    kind: "hsv",
    lower: { h: 0, s: 0, v: 236 },
    upper: { h: 180, s: 20, v: 255 },
  },
  // Every pixel: "6" and "8" differ in two.
  threshold: 0.99,
} as const;

/** A whole number on the coloured plate of a cauldron. The plate is as bright
 *  as the digits, and only has more colour. */
export const readCountText = async (
  game: Pick<Game, "look">,
  { centre, y }: { centre: number; y: number }
): Promise<number | null> => {
  const region: Rect = { x: centre - 24, y, width: 48, height: 12 };
  const seen = await game.look(
    Object.fromEntries(
      [..."0123456789"].map((digit) => [
        digit,
        { ...COUNT_DIGIT, image: `${GLYPHS}/count/digit_${digit}`, region },
      ])
    )
  );
  const digits = Object.entries(seen)
    .flatMap(([digit, sightings]) =>
      sightings.map(({ point }) => ({
        digit,
        from: point.x - COUNT_MIDDLE,
        to: point.x - COUNT_MIDDLE + PRICE_FONT.advance[digit]![0]!,
      }))
    )
    .sort((a, b) => a.from - b.from);
  const [first, last] = [digits[0], digits.at(-1)];
  if (!first || !last) {
    return null;
  }
  // With a digit covered there is a gap, or the rest stands beside the middle.
  const isWhole = digits.every(
    ({ to }, i) => i === digits.length - 1 || digits[i + 1]!.from === to
  );
  return isWhole && Math.abs((first.from + last.to) / 2 - centre) <= 1
    ? Number(digits.map(({ digit }) => digit).join(""))
    : null;
};

/** A text that starts at a known place says nothing of what is covered at its
 *  end: `after`, a point just right of it, must show the plain ground. */
const pointAfter = (next: number, y: number): Point => ({
  x: next + 1,
  y: y + 8,
});

/** Of the price letters, those that are digits: the same shapes are used for
 *  the levels of Boosts, liquids and Pay 2 Win. */
const DIGITS = PRICE_FONT.glyphs.filter(({ text }) => NUMBER.test(text));

const isRead = ({ text }: TextPlace): boolean => text !== null;
const digitAdvance = ({ text }: TextPlace): number =>
  PRICE_FONT.advance[text!]![0]!;

/**
 * The number at the end of a centred text whose words are known, such as
 * "CAP~12". With a letter missing at either end the text would stand beside
 * its middle, so it is then null.
 */
export const readNumberAfter = async (
  game: Pick<Game, "readText">,
  {
    centre,
    y,
    words,
    reach,
    fillV = FILL_V,
  }: {
    centre: number;
    y: number;
    /** How wide what stands before the number is. */
    words: number;
    /** How far from the middle to read. */
    reach: number;
    fillV?: number;
  }
): Promise<number | null> => {
  const { places } = await game.readText({
    region: { x: centre - reach, y, width: 2 * reach, height: 12 },
    glyphs: DIGITS,
    fillV,
    accept: EXACT,
  });
  // The edge of a box can stand after the number.
  const read = places.slice(0, places.findLastIndex(isRead) + 1);
  const digits = read.slice(read.findLastIndex((place) => !isRead(place)) + 1);
  const [first, last] = [digits[0], digits.at(-1)];
  if (!first || !last) {
    return null;
  }
  const isWhole = digits
    .slice(0, -1)
    .every((digit, i) => digits[i + 1]!.x - digit.x === digitAdvance(digit));
  // The first column of a digit's cell is its outline.
  const from = first.x - 1 - words;
  const to = last.x - 1 + digitAdvance(last);
  return isWhole && Math.abs((from + to) / 2 - centre) <= 1
    ? Number(digits.map(({ text }) => text).join(""))
    : null;
};

/** Digits that stand on a picture, each read in its own cell: "" or "?" where
 *  there is none. All off one Frame. */
export const readDigitCells = async (
  game: Pick<Game, "readTexts">,
  cells: Point[]
): Promise<string[]> =>
  (
    await game.readTexts({
      // Without the outline at both sides, beside which the picture shows.
      regions: cells.map(({ x, y }) => ({
        x: x + 1,
        y,
        width: 7,
        height: 12,
      })),
      glyphs: DIGITS,
      fillV: FILL_V,
      accept: EXACT,
    })
  ).texts;

/** The Particle upgrades left. A fourth digit runs under the button. */
export const readLeftText = async (
  game: Pick<Game, "readText">,
  { x, y }: Point
): Promise<{ left: number; after: Point } | null> => {
  const line = await readLine(game, {
    font: LEFT_FONT,
    y,
    from: x,
    to: x + 27,
    start: x,
  });
  const left = wholeNumber(line);
  return line && left !== null
    ? { left, after: pointAfter(line.next, y) }
    : null;
};

/** Prisma fragments, "7/10". */
export const readFragmentsText = async (
  game: Pick<Game, "readText">,
  { centre, y }: { centre: number; y: number }
): Promise<number | null> => {
  // A spark stands left of the text and touches a "1" of three digits, so the
  // read starts right of it. Wider digits start a column before that.
  for (const reach of [25, 26]) {
    const line = await readLine(game, {
      font: PRICE_FONT,
      y,
      from: centre - reach,
      to: centre + 29,
      centre,
    });
    const [, held] = /^(\d+)\/10$/.exec(line?.text ?? "") ?? [];
    if (held !== undefined) {
      return Number(held);
    }
  }
  return null;
};

/** "240K/2.11K" as the game prints it. */
export type ShownPrice = {
  have: string;
  /** Compare it with `shownAmount`. */
  need: string;
  /** A point of the "/", whose colour says whether it is enough. */
  slash: Point;
  /** Must show the plain ground. null where the unit ends the text. */
  after: Point | null;
};

/** Decimals never stand without a unit. */
const AMOUNT = String.raw`(?:\d+(?:\.\d{1,2})?(?:K|M|B|T|QQ?|e\d+)|\d+)`;
/** Up to two decimals without a unit: what is held of a liquid below 100, and
 *  the first bars of a cauldron. */
const SMALL = String.raw`\d{1,2}\.\d{1,2}`;
const HELD = new RegExp(`^(${SMALL}|${AMOUNT})/(${SMALL}|${AMOUNT})$`);
const PRICE = new RegExp(`^(${AMOUNT})/(${AMOUNT})$`);
/** No letter follows one of these. */
const LAST_LETTER = /[KMBT]$/;
/** "99.9M/99.9M", which no text is longer than. */
const LONGEST_PRICE = 90;

/** The text on a bar, null where it does not read or changed meanwhile. */
const readOnBar = async (
  game: Pick<Game, "readText" | "readTexts">,
  { centre, y }: { centre: number; y: number },
  reach: number
): Promise<string | null> => {
  const region: Rect = {
    x: centre - reach,
    y: y + HELD_ROWS,
    width: 2 * reach,
    height: HELD_FONT.height,
  };
  const line = await readLine(game, {
    font: HELD_FONT,
    y: region.y,
    from: region.x,
    to: region.x + region.width,
    centre,
    fillV: HELD_FILL_V,
  });
  if (!line?.ended) {
    return null;
  }
  const sixes = line.places.filter(({ text }) => text === "6");
  if (sixes.length === 0) {
    return line.text;
  }
  // Off one Frame with the text itself, so the feet are those of its letters.
  const { texts } = await game.readTexts({
    regions: [
      region,
      ...sixes.map(({ x }) => ({ x, y: y + B_FOOT, width: 1, height: 1 })),
    ],
    glyphs: HELD_FONT.glyphs,
    fillV: HELD_FILL_V,
    accept: EXACT,
  });
  const [again, ...feet] = texts;
  return again === line.shown
    ? line.places
        .map((place) => (feet[sixes.indexOf(place)] ? "B" : place.text))
        .join("")
    : null;
};

/** What is held can change between the two reads of a text with a "6". */
const BAR_READS = 3;

/** "12.5/450", what a bar holds and what fills it. */
export const readHeldText = async (
  game: Pick<Game, "readText" | "readTexts">,
  { reach = 60, ...at }: { centre: number; y: number; reach?: number }
): Promise<{ have: string; cap: string } | null> => {
  for (let i = 0; i < BAR_READS; i++) {
    const [, have, cap] =
      HELD.exec((await readOnBar(game, at, reach)) ?? "") ?? [];
    if (have !== undefined && cap !== undefined) {
      return { have, cap };
    }
  }
  return null;
};

/** Whether no letter stands in the cell at this point. The feet of a level's
 *  digits reach into its upper rows only, a letter always into the lower ones. */
const isLowerHalfClear = async (
  game: Pick<Game, "readText">,
  { x, y }: Point
): Promise<boolean> => {
  const { places } = await game.readText({
    region: { x, y: y + 5, width: 9, height: 6 },
    glyphs: PRICE_FONT.glyphs,
    fillV: FILL_V,
    accept: EXACT,
  });
  return places.length === 0;
};

export const readPriceText = async (
  game: Pick<Game, "readText">,
  { x, y }: Point,
  /** Where another picture starts, right of the text. */
  othersFrom?: number
): Promise<ShownPrice | null> => {
  const line = await readLine(game, {
    font: PRICE_FONT,
    y,
    // Not the outline: the picture left of a price reaches under it.
    from: x + 1,
    to: x + LONGEST_PRICE,
    start: x,
    othersFrom,
  });
  const [, have, need] = PRICE.exec(line?.text ?? "") ?? [];
  if (!line || have === undefined || need === undefined) {
    return null;
  }
  const isEnded = LAST_LETTER.test(need);
  if (
    !isEnded &&
    !line.ended &&
    !(await isLowerHalfClear(game, { x: line.next, y }))
  ) {
    return null;
  }
  const slash = line.places.find(({ text }) => text === "/")!;
  return {
    have,
    need,
    slash: { x: slash.x + 2, y: y + 5 },
    after: isEnded ? null : pointAfter(line.next, y),
  };
};
