// The numbers on the Opponent and Upgrades tabs that a Minehead game is
// started by (#569). Every line is looked for on the rows around its own, and
// one with a letter that does not read tells nothing: a number short of a digit
// would pass for a true one.

import { serverHpValue } from "@/shared/minehead/rules";
import type {
  Game,
  Point,
  ReadTextRequest,
  TextGlyph,
  TextPlace,
} from "../../../game/game";
import { headingText } from "../../_shared/game-text";
import { TIER_LABEL } from "../sushi-station/board-reader";
import { opponentWithHp, readTabHp } from "./opponent-tab";
import { shownNumber } from "./shown-number";

const GLYPHS = "ui/map/world-7/minehead";
const EXACT = { maxDistance: 0, margin: 1 };
const DIGITS = [..."0123456789"];

const glyphs = (dir: string, named: Record<string, string>): TextGlyph[] =>
  Object.entries(named).map(([name, text]) => ({
    text,
    image: `${GLYPHS}/${dir}/${name}`,
  }));
const digits = (dir: string): TextGlyph[] =>
  glyphs(dir, Object.fromEntries(DIGITS.map((d) => [`digit_${d}`, d])));

/** How far a line may stand from its row, and from its place in it. */
const ROWS_OFF: readonly number[] = [0, -2, -1, 1, 2];
const OFF_PLACE = 4;

type Line = { y: number; request: (y: number) => ReadTextRequest };

/** "3 Depth Charges" beside a picture of one. Only the digits and the "D" have
 *  a glyph; the HP's heart is right under the line. */
export const CHARGES_LINE: Line = {
  y: 282,
  request: (y) => ({
    region: { x: 230, y, width: 260, height: 21 },
    glyphs: [...digits("charges"), ...glyphs("charges", { letter_D: "D" })],
    fillV: 255,
    accept: EXACT,
  }),
};
const CHARGES_CENTRE = 367;

/** The big digit under "Tries Left": grey in a light outline, on a panel of V
 *  38 to 39. */
export const TRIES_LINE: Line = {
  y: 414,
  request: (y) => ({
    region: { x: 190, y, width: 50, height: 37 },
    glyphs: digits("tries"),
    fillV: 60,
    accept: EXACT,
  }),
};
const TRIES_CENTRE = 214;

/** "None!" there instead, without a daily try. */
export const NO_TRIES_LINE: Line = {
  y: 418,
  request: (y) => headingText({ x: 180, y, width: 70 }),
};

/** This tab's font, of which the shared one has no "/". */
export const headingWithSlash = (region: {
  x: number;
  y: number;
  width: number;
}): ReadTextRequest => {
  const request = headingText(region);
  return {
    ...request,
    glyphs: [...request.glyphs, ...glyphs("upgrades", { heading_slash: "/" })],
  };
};

const HEADER_Y = 154;
/** One of the numbers at the top of the Upgrades tab: its letters begin at a
 *  fixed place, behind an icon. */
const headerLine = (starts: number, width: number) => ({
  y: HEADER_Y,
  starts,
  request: (y: number): ReadTextRequest =>
    headingWithSlash({ x: starts - 3, y, width }),
});
/** "5 Lives", "11,541/hr" and "5,870 Base DMG". */
export const LIVES_LINE = headerLine(161, 62);
export const CURRENCY_LINE = headerLine(249, 98);
export const BASE_DAMAGE_LINE = headerLine(377, 140);

const readLine = async <T>(
  game: Pick<Game, "readText">,
  { y, request }: Line,
  parse: (places: readonly TextPlace[]) => T | null
): Promise<T | null> => {
  for (const off of ROWS_OFF) {
    const { places } = await game.readText(request(y + off));
    const value = parse(places);
    if (value !== null) {
      return value;
    }
  }
  return null;
};

const textOf = (places: readonly TextPlace[]): string =>
  places.map(({ text }) => text ?? "?").join("");

const isCentred = (places: readonly TextPlace[], centre: number): boolean => {
  const [first] = places;
  const last = places.at(-1);
  return (
    first !== undefined &&
    last !== undefined &&
    Math.abs((first.x + last.x + last.width) / 2 - centre) <= OFF_PLACE
  );
};

const readDepthCharges = (game: Pick<Game, "readText">) =>
  readLine(game, CHARGES_LINE, (places) => {
    const end = places.findIndex(({ text }) => text === "D");
    const start =
      places.findLastIndex(({ text }, i) => text === null && i < end) + 1;
    const line = places.slice(start);
    return end > start && isCentred(line, CHARGES_CENTRE)
      ? Number(textOf(places.slice(start, end)))
      : null;
  });

/** The daily tries left, 0 with "None!"; null when neither reads. */
export const readTriesLeft = async (
  game: Pick<Game, "readText">
): Promise<number | null> =>
  (await readLine(game, TRIES_LINE, (places) => {
    const text = textOf(places);
    return /^\d+$/.test(text) && isCentred(places, TRIES_CENTRE)
      ? Number(text)
      : null;
  })) ??
  (await readLine(game, NO_TRIES_LINE, (places) =>
    textOf(places) === "None!" ? 0 : null
  ));

/** The number before `unit`. The font's "0" reads as an "O", and its point as
 *  a comma, of which a shortened number has none. */
const headerNumber = (
  places: readonly TextPlace[],
  starts: number,
  unit: string
): number | null => {
  const [first] = places;
  const text = textOf(places);
  if (
    first === undefined ||
    Math.abs(first.x - starts) > OFF_PLACE ||
    !text.endsWith(unit)
  ) {
    return null;
  }
  const number = text.slice(0, -unit.length).replaceAll("O", "0");
  const isShort = /[A-Za-z]/.test(number);
  return (
    shownNumber(isShort ? number.replace(",", ".") : number)?.value ?? null
  );
};

/** What the Opponent tab shows; null for what does not read. */
export type OpponentTab = {
  /** Its index, told by the HP. */
  opponent: number | null;
  hp: number | null;
  /** The game's server value, by the HP; null also where it does not count. */
  serverHp: number | null;
  depthCharges: number | null;
  triesLeft: number | null;
};

export const readOpponentTab = async (
  game: Pick<Game, "readText">
): Promise<OpponentTab> => {
  const hp = (await readTabHp(game))?.value ?? null;
  const opponent = hp === null ? null : opponentWithHp(hp);
  return {
    opponent,
    hp,
    serverHp:
      hp === null || opponent === null ? null : serverHpValue(opponent, hp),
    depthCharges: await readDepthCharges(game),
    triesLeft: await readTriesLeft(game),
  };
};

/** What the Upgrades tab shows over its rows; null for what does not read. */
export type UpgradesTab = {
  lives: number | null;
  currencyPerHour: number | null;
  baseDamage: number | null;
};

export const readUpgradesTab = async (
  game: Pick<Game, "readText">
): Promise<UpgradesTab> => {
  const read = (
    line: ReturnType<typeof headerLine>,
    unit: string
  ): Promise<number | null> =>
    readLine(game, line, (places) => headerNumber(places, line.starts, unit));
  return {
    lives: await read(LIVES_LINE, "Lives"),
    currencyPerHour: await read(CURRENCY_LINE, "/hr"),
    baseDamage: await read(BASE_DAMAGE_LINE, "BaseDMG"),
  };
};

// ── The tab in front, and START ──────────────────────────────────────────────

export const TAB_POINTS = {
  opponents: { x: 233, y: 122 },
  upgrades: { x: 452, y: 122 },
  bonuses: { x: 643, y: 122 },
} as const satisfies Record<string, Point>;
export type Tab = keyof typeof TAB_POINTS;

/** The letters of the tab in front are near white, those of the others grey:
 *  781 to 908 such pixels there, and none in the others. */
const TAB_LETTERS = { width: 150, height: 26, brightV: 225 };
const TAB_BRIGHT = 400;

/** The tab in front; null when it cannot be told, as with the screen closed. */
export const tabInFront = async (
  game: Pick<Game, "readSlots">
): Promise<Tab | null> => {
  const { slots } = await game.readSlots({
    positions: Object.values(TAB_POINTS),
    label: TIER_LABEL,
    sample: { x: 0, y: 0 },
    region: TAB_LETTERS,
  });
  const bright = (Object.keys(TAB_POINTS) as Tab[]).filter(
    (_, i) => slots[i]!.bright >= TAB_BRIGHT
  );
  return bright.length === 1 ? bright[0]! : null;
};

/** START GAME on the Opponent tab. It takes a daily try at once. */
export const START_POINT: Point = { x: 430, y: 425 };
/** Its letters, which grow and shrink a little: 2,800 to 3,000 pixels are
 *  lighter than the panel under them. */
const START_LETTERS = { width: 269, height: 31, brightV: 96 };
const START_BRIGHT = 1000;

/** Whether START shows, on the Opponent tab. */
export const isStartShown = async (
  game: Pick<Game, "readSlots">
): Promise<boolean> => {
  if ((await tabInFront(game)) !== "opponents") {
    return false;
  }
  const { slots } = await game.readSlots({
    positions: [START_POINT],
    label: TIER_LABEL,
    sample: { x: 0, y: 0 },
    region: START_LETTERS,
  });
  return slots[0]!.bright >= START_BRIGHT;
};
