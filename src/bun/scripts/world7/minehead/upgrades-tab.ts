// The Upgrades tab of the Minehead screen (#570): six rows of the 29 Minehead
// upgrades, each with its name, level, cost and button. Measured on four Frames
// of the tab and checked against the game's code of 2026-12-20.

import { UPGRADES } from "@/shared/minehead/tables";
import type { Game, Hsv, Point, TextGlyph } from "../../../game/game";
import { headingText, titleText } from "../../_shared/game-text";
import { type ShownNumber, shownNumber } from "./shown-number";
import { type Look, readPlaces } from "./spots";

const GLYPHS = "ui/map/world-7/minehead/upgrades";
const glyph = (text: string, image: string): TextGlyph => ({
  text,
  image: `${GLYPHS}/${image}`,
});

export const UPGRADES_TAB: Point = { x: 452, y: 122 };

/** Rows in view, and how far apart they are. */
export const ROWS = 6;
const ROW_STEP = 52;
/** The upgrade in the first row with the list at its end. */
export const LAST_FIRST = UPGRADES.length - ROWS;

/** Where the scroll bar takes a click that puts an upgrade in the first row. */
export const scrollPoint = (first: number): Point => ({
  x: 729,
  y: Math.round(157 + 13.08 * (first + 0.5)),
});

/** In the middle of a row's button. */
export const buyPoint = (row: number): Point => ({
  x: 648,
  y: 200 + ROW_STEP * row,
});

const colours = (...hsv: [h: number, s: number, v: number][]): Hsv[] =>
  hsv.map(([h, s, v]) => ({ h, s, v }));

/** `dull`: the level cannot be bought, or the mouse is down on it. The others
 *  stand there while the Minehead Doubler switch is on: a click then places a Minehead
 *  Doubler. */
type ButtonPicture =
  | "lit"
  | "dull"
  | "doubler"
  | "doublerPressed"
  | "doublerNoneLeft"
  | "doublerRefused";

/** The button of a row, from the game's font picture 746. */
export const UPGRADE_BUTTON: Look<ButtonPicture> = {
  at: [
    { x: 4, y: 2 },
    { x: 93, y: 34 },
    { x: 42, y: 35 },
    { x: 67, y: 2 },
    { x: 8, y: 35 },
    { x: 35, y: 4 },
    { x: 67, y: 28 },
    { x: 92, y: 8 },
    { x: 25, y: 23 },
    { x: 51, y: 16 },
    { x: 2, y: 19 },
    { x: 19, y: 8 },
  ],
  pictures: {
    lit: colours(
      [100, 38, 255],
      [108, 42, 122],
      [111, 42, 115],
      [102, 18, 255],
      [106, 41, 137],
      [101, 40, 236],
      [104, 40, 204],
      [103, 39, 203],
      [106, 40, 178],
      [0, 1, 255],
      [111, 40, 45],
      [102, 40, 228]
    ),
    dull: colours(
      [0, 0, 0],
      [110, 49, 62],
      [103, 50, 128],
      [0, 0, 0],
      [103, 50, 128],
      [103, 17, 137],
      [0, 0, 0],
      [105, 49, 114],
      [107, 54, 90],
      [0, 2, 137],
      [105, 57, 18],
      [104, 49, 125]
    ),
    doubler: colours(
      [29, 112, 255],
      [11, 194, 185],
      [11, 196, 104],
      [28, 43, 255],
      [11, 194, 185],
      [26, 146, 255],
      [16, 192, 226],
      [18, 192, 250],
      [13, 192, 203],
      [98, 4, 255],
      [11, 196, 69],
      [24, 155, 255]
    ),
    doublerPressed: colours(
      [18, 211, 179],
      [11, 213, 132],
      [10, 214, 75],
      [27, 49, 183],
      [11, 213, 132],
      [26, 160, 183],
      [15, 210, 158],
      [18, 211, 179],
      [0, 0, 0],
      [98, 6, 183],
      [11, 217, 40],
      [25, 169, 183]
    ),
    doublerNoneLeft: colours(
      [0, 0, 108],
      [0, 0, 79],
      [0, 0, 44],
      [0, 0, 166],
      [0, 0, 79],
      [0, 0, 128],
      [0, 0, 96],
      [0, 0, 108],
      [0, 0, 0],
      [0, 0, 181],
      [0, 0, 23],
      [0, 0, 125]
    ),
    doublerRefused: colours(
      [0, 0, 108],
      [0, 0, 79],
      [0, 0, 44],
      [0, 0, 166],
      [0, 0, 79],
      [0, 0, 128],
      [0, 0, 96],
      [0, 0, 108],
      [0, 0, 0],
      [0, 45, 198],
      [0, 0, 23],
      [0, 0, 125]
    ),
  },
};

/** What a row's button says of the Minehead Doubler switch and of the level. "switch":
 *  it is on. null: something else is there. */
export type RowButton = "lit" | "dull" | "switch";

export const buttonCorner = (row: number): Point => ({
  x: 611,
  y: 181 + ROW_STEP * row,
});

/** The buttons of all six rows; a row that Research has not opened has none. */
export const readButtons = async (
  game: Pick<Game, "readSlots">
): Promise<(RowButton | null)[]> => {
  const { buttons } = await readPlaces(game, {
    buttons: Array.from({ length: ROWS }, (_, row) => ({
      look: UPGRADE_BUTTON,
      corner: buttonCorner(row),
    })),
  });
  return buttons.map(({ name }) =>
    name === null || name === "lit" || name === "dull" ? name : "switch"
  );
};

// ── The text ───────────────────────────────────────────────────────────────

/** This font has no "0" of its own. */
const digits = (text: string): string => text.replaceAll("O", "0");

const withSlash = (region: { x: number; y: number; width: number }) => {
  const request = headingText(region);
  return {
    ...request,
    glyphs: [...request.glyphs, glyph("/", "heading_slash")],
  };
};

/** The line over the list is only on this tab. */
export type TabHeader = {
  /** null when it does not read: from 100 million on it is shortened. */
  baseDamage: number | null;
  currencyPerHour: number | null;
};

const HEADER_REQUEST = withSlash({ x: 150, y: 154, width: 580 });

/** null when the Upgrades tab is not in front. */
export const readHeader = async (
  game: Pick<Game, "readText">
): Promise<TabHeader | null> => {
  const { text } = await game.readText(HEADER_REQUEST);
  if (!text.includes("BaseDMG")) {
    return null;
  }
  const numberIn = (found: RegExpExecArray | null): number | null =>
    shownNumber(digits(found?.[1] ?? ""))?.value ?? null;
  return {
    baseDamage: numberIn(/(?:^|\?)([\dO,]+)BaseDMG/.exec(text)),
    currencyPerHour: numberIn(/(?:^|\?)([\dO,]+)\/hr/.exec(text)),
  };
};

/** By how many lines the text under a name has, from the most common. */
const NAME_TOPS = [179, 185, 173];

/** A name as the font gives it back: no spaces, and a "j" reads as an "i". */
const asRead = (name: string): string =>
  name.replaceAll(" ", "").replaceAll("j", "i");
const NAMES = UPGRADES.map(({ name }) => asRead(name));
/** The game writes its largest number behind this one. */
const NUMBAS = asRead("Numbas");

export const upgradeNamed = (text: string): number | null => {
  const at = NAMES.indexOf(
    text.startsWith(`${NUMBAS}?Current`) ? NUMBAS : text
  );
  return at < 0 ? null : at;
};

/** Which upgrade a row holds, by its name; null when none reads. */
export const readRowUpgrade = async (
  game: Pick<Game, "readText">,
  row: number
): Promise<number | null> => {
  for (const top of NAME_TOPS) {
    const { text } = await game.readText(
      headingText({ x: 176, y: top + ROW_STEP * row, width: 325 })
    );
    const upgrade = upgradeNamed(text);
    if (upgrade !== null) {
      return upgrade;
    }
  }
  return null;
};

/** The upgrade in the first row, told by the first row that reads; null when
 *  none does. */
export const readFirst = async (
  game: Pick<Game, "readText">
): Promise<number | null> => {
  for (let row = 0; row < ROWS; row++) {
    const upgrade = await readRowUpgrade(game, row);
    if (upgrade !== null) {
      return upgrade - row;
    }
  }
  return null;
};

export type UpgradeRow = {
  upgrade: number | null;
  /** "max": the game sells no more. */
  level: number | "max" | null;
  /** The last level; null also for an upgrade that has none. */
  cap: number | null;
  /** The Mine Currency owned, and what the next level costs. */
  have: ShownNumber | null;
  cost: ShownNumber | null;
  button: RowButton | null;
};

const COLUMN = { x: 505, width: 95 };
const MAX_LEVEL_TOP = 195;

const readLevel = async (
  game: Pick<Game, "readText">,
  row: number
): Promise<Pick<UpgradeRow, "level" | "cap">> => {
  const { text } = await game.readText(
    withSlash({ ...COLUMN, y: 184 + ROW_STEP * row })
  );
  const [, level, cap] =
    /^Lv(\d{1,3}(?:,?\d{3})*)(?:\/(\d+))?$/.exec(digits(text)) ?? [];
  if (level !== undefined) {
    return {
      level: Number(level.replaceAll(",", "")),
      cap: cap === undefined ? null : Number(cap),
    };
  }
  const { region, ...request } = titleText(
    { ...COLUMN, y: MAX_LEVEL_TOP + ROW_STEP * row },
    "capitals"
  );
  const max = await game.readText({
    ...request,
    region,
    glyphs: [..."MAXLV"].map((letter) => glyph(letter, `max_${letter}`)),
  });
  return { level: max.text === "MAXLV" ? "max" : null, cap: null };
};

/** "6.25M/23.6K" behind the currency's icon. The slash of a cost that is too
 *  high is drawn otherwise, and does not read. */
const readMoney = async (
  game: Pick<Game, "readText">,
  row: number
): Promise<Pick<UpgradeRow, "have" | "cost">> => {
  const request = titleText({ ...COLUMN, y: 206 + ROW_STEP * row });
  const { text } = await game.readText({
    ...request,
    glyphs: [
      ...request.glyphs,
      glyph("/", "title_slash"),
      glyph(".", "title_dot"),
    ],
  });
  const [, have = "", cost = ""] =
    /^\?*([\d.,A-Za-z]+)[/?]([\d.,A-Za-z]+)$/.exec(text) ?? [];
  return { have: shownNumber(have), cost: shownNumber(cost) };
};

/** One row as it is now. */
export const readRow = async (
  game: Pick<Game, "readText" | "readSlots">,
  row: number
): Promise<UpgradeRow> => ({
  upgrade: await readRowUpgrade(game, row),
  ...(await readLevel(game, row)),
  ...(await readMoney(game, row)),
  // The last read, for a click right after it.
  button: (await readButtons(game))[row]!,
});
