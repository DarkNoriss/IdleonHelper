// A Minehead game as a Script sees it (ADR 0075, #567). Every picture, glyph
// and place is from the game's own files and code; on Frames of a game they
// matched to the pixel. What does not match is null, "cannot tell", and never
// the nearest guess.
//
// Seen live on one account only, on the 7x4 grid (#539): the tiles 5 to 8 and
// 1.2X, the Depth Charge, one Block and up to five lives. The other tiles and
// grids, the additive bonus and shortened numbers are from the game's files and
// code alone. Flags are not read (ADR 0074).

import type { GameKit } from "@/shared/minehead/game";
import type { GridSize } from "@/shared/minehead/tables";
import type {
  Classification,
  Game,
  Point,
  ReadTextRequest,
} from "../../../game/game";
import {
  ADDITIVE_LINE,
  centredText,
  CROWN_LINE,
  HIT_LINE,
  HP_LINE,
  USES_LINE,
} from "./game-numbers";
import {
  ATTACK,
  BLUE_CROWN,
  COVER,
  DEPTH_CHARGE_BUTTON,
  GOLDEN_TILE,
  LIFE,
  PANEL,
} from "./looks";
import { shownNumber, type ShownNumber } from "./shown-number";
import { type Place, readPlaces } from "./spots";
import { tileRects } from "./tile-layout";

/** What a game is played with. The screen is read by it: it says how many
 *  icons there are and what is drawn at all. */
export type GameSetup = { grid: GridSize; kit: GameKit };

const FROM_WINDOW: Point = { x: 0, y: 0 };

// ── Whether a game stands ───────────────────────────────────────────────────

/** Under this share of matching points a picture is not there at all. */
const NOT_THERE = 0.5;

/**
 * Whether a Minehead game stands on the screen; null when that cannot be told,
 * as with a message from Lava over ATTACK. While the screen opens or closes
 * nothing is at its place yet, so ask when it stands still.
 */
export const isGameStanding = async (
  game: Pick<Game, "readSlots">
): Promise<boolean | null> => {
  const { panel, attack } = await readPlaces(game, {
    panel: [{ look: PANEL, corner: FROM_WINDOW }],
    attack: [{ look: ATTACK, corner: FROM_WINDOW }],
  });
  const seen = [...panel, ...attack];
  if (seen.every(({ name }) => name !== null)) {
    return true;
  }
  return seen.every(({ matches }) => matches < NOT_THERE) ? false : null;
};

// ── The grid, with lives and Blocks ─────────────────────────────────────────

export type TileRead =
  | { state: "covered"; golden: boolean }
  | {
      state: "revealed";
      /** Its number as in the rules module, 0 a Depth Charge. Never null from a
       *  read: a Script puts null for a tile it gave up on, which then counts
       *  as revealed and adds nothing (ADR 0074). */
      tile: number | null;
      blueCrown: boolean;
    };

export type GridRead = {
  /** Row by row. null: cannot tell, as while its cover still flies away. */
  tiles: (TileRead | null)[];
  lives: number | null;
  blocks: number | null;
};

const TILE_PICTURES = "ui/map/world-7/minehead/tiles";
/** The numbers of the game's pictures of tiles. */
export const TILE_KINDS: readonly number[] = [
  ...Array.from({ length: 31 }, (_, kind) => kind),
  ...Array.from({ length: 10 }, (_, kind) => 40 + kind),
];
/** The middle of each tile over its ground, white where V is 150 or more. At
 *  the 170 of the research a 7 has no pixel left. A Depth Charge never has a
 *  Blue Crown. */
const TILE_TEMPLATES = TILE_KINDS.flatMap((kind) => {
  const plain = `${TILE_PICTURES}/tile_${kind}`;
  return kind === 0 ? [plain] : [plain, `${plain}_crown`];
});
const TILE_FILL_V = 150;
const TILE_MIDDLE = { from: 6, size: 40 };
/** A tile matches its own picture at 1; the closest two kinds match at 0.79. */
const TILE_THRESHOLD = 0.95;
/** Bright pixels in the middle of a cover that lies still. */
const COVER_FILL = { plain: 0, golden: 60 } as const;

const tileOf = (
  cover: "plain" | "golden" | null,
  { image, nonZeroPixels }: Classification
): TileRead | null => {
  const [, kind, crown] = /^tile_(\d+)(_crown)?$/.exec(image ?? "") ?? [];
  if (kind !== undefined) {
    return {
      state: "revealed",
      tile: Number(kind),
      blueCrown: crown !== undefined,
    };
  }
  // The colours are of an earlier Frame: the cover must lie there still
  return cover !== null && nonZeroPixels === COVER_FILL[cover]
    ? { state: "covered", golden: cover === "golden" }
    : null;
};

/** One icon each, from the lowest row up: three, then two. */
export const lifePlaces = (most: number): Place<keyof typeof LIFE.pictures>[] =>
  Array.from({ length: most }, (_, n) => {
    const row = Math.floor((2 * n) / 5);
    const inFive = n % 5;
    return {
      look: LIFE,
      corner: {
        x: 13 + 18 * (row % 2) + 36 * (inFive - 3 * Math.floor(inFive / 3)),
        y: 331 - 27 * row,
      },
    };
  });

/** How many of the first icons are `name`s, when only the others follow. */
const leading = <Name extends string>(
  icons: readonly (Name | null)[],
  name: Name
): number => {
  const end = icons.findIndex((icon) => icon !== name);
  return end < 0 ? icons.length : end;
};

/**
 * The icons are drawn over the lives from the first on: a Block hides the life
 * under it (game code). So lives are all the icons that are not lost ones, and
 * with several Blocks and no heart they cannot be told.
 */
const livesAndBlocks = (
  icons: readonly (keyof typeof LIFE.pictures | null)[],
  mostBlocks: number
): Pick<GridRead, "lives" | "blocks"> => {
  const blocks = leading(icons, "block");
  const hearts = leading(icons.slice(blocks), "life");
  const lost = leading(icons.slice(blocks + hearts), "lost");
  if (blocks + hearts + lost !== icons.length) {
    return { lives: null, blocks: null };
  }
  return {
    lives: hearts === 0 && blocks > 1 ? null : blocks + hearts,
    blocks: blocks === icons.length && mostBlocks > blocks ? null : blocks,
  };
};

/** Every tile, with the lives and Blocks: the read after each click. */
export const readGrid = async (
  game: Pick<Game, "readSlots" | "classify">,
  { grid, kit }: GameSetup
): Promise<GridRead> => {
  const tiles = tileRects(grid);
  const { icons, covers } = await readPlaces(game, {
    icons: lifePlaces(kit.lives),
    covers: tiles.map(({ x, y }) => ({ look: COVER, corner: { x, y } })),
  });
  const kinds = await game.classify({
    regions: tiles.map(({ x, y }) => ({
      x: x + TILE_MIDDLE.from,
      y: y + TILE_MIDDLE.from,
      width: TILE_MIDDLE.size,
      height: TILE_MIDDLE.size,
    })),
    templates: TILE_TEMPLATES,
    matcher: {
      kind: "hsv",
      lower: { h: 0, s: 0, v: TILE_FILL_V },
      upper: { h: 179, s: 255, v: 255 },
    },
    threshold: TILE_THRESHOLD,
  });
  return {
    ...livesAndBlocks(
      icons.map(({ name }) => name),
      kit.blocks
    ),
    tiles: kinds.map((kind, i) => tileOf(covers[i]!.name, kind)),
  };
};

// ── What else a Turn starts with ────────────────────────────────────────────

export type ButtonRead = {
  /** null while it is broken: then the screen does not show them. */
  uses: number | null;
  /** For the rest of the Turn. */
  broke: boolean;
};

/** null: cannot tell. */
export type CountersRead = {
  /** Those that can still be used in this game. */
  goldenTiles: number | null;
  button: ButtonRead | null;
  /** Percent. */
  additive: number | null;
  /** Towards the next crown. */
  blueCrowns: number | null;
  /** Crowns completed in this Turn, by the multiplier shown. */
  crowns: number | null;
  /** "none" when no number is drawn, as from the moment a game is won. The
   *  Opponent tab has to confirm that. */
  hp: ShownNumber | "none" | null;
};

/** Icons above this are in the title bar and not drawn. */
const GAME_TOP = 32;

/** Four to a row, each row centred, above the lives. */
export const goldenPlaces = ({
  goldenTiles,
  lives,
}: GameKit): Place<keyof typeof GOLDEN_TILE.pictures>[] =>
  Array.from({ length: goldenTiles }, (_, n) => {
    const row = Math.floor(n / 4);
    return {
      look: GOLDEN_TILE,
      corner: {
        x: 67 + 28 * (n % 4) - 14 * Math.min(4, goldenTiles - 4 * row),
        y: 323 - 30 * row - 27 * Math.floor((2 * lives + 3) / 5),
      },
    };
  }).filter(({ corner }) => corner.y >= GAME_TOP);

const goldenLeft = (
  icons: readonly (keyof typeof GOLDEN_TILE.pictures | null)[],
  all: number
): number | null => {
  const left = leading(icons, "left");
  const used = leading(icons.slice(left), "used");
  if (left + used !== icons.length) {
    return null;
  }
  // With more than the window has room for, a used one must be in view
  return icons.length === all || used > 0 ? left : null;
};

export const crownPlaces = [0, 1, 2].map((n) => ({
  look: BLUE_CROWN,
  corner: { x: 640 + 23 * n, y: 81 },
}));

const filledCrowns = (
  icons: readonly (keyof typeof BLUE_CROWN.pictures | null)[]
): number | null => {
  const filled = leading(icons, "filled");
  const empty = leading(icons.slice(filled), "empty");
  return filled + empty === icons.length ? filled : null;
};

/** The multiplier shows two decimals. */
const CROWN_ROUNDING = 0.0051;
const MOST_CROWNS = 24;

/** Of the button that shows a Depth Charge. */
export const BUTTON_CORNER: Point = { x: 127, y: 52 };

const crownsOf = (shown: number, perCrown: number): number | null => {
  const fits = Array.from({ length: MOST_CROWNS + 1 }, (_, n) => n).filter(
    (n) => Math.abs(perCrown ** n - shown) <= CROWN_ROUNDING
  );
  return fits.length === 1 ? fits[0]! : null;
};

const readCentred = async (
  game: Pick<Game, "readText">,
  { request, centre }: { request: ReadTextRequest; centre: number }
): Promise<string | null> => centredText(await game.readText(request), centre);

const readUses = async (
  game: Pick<Game, "readText">,
  look: keyof typeof DEPTH_CHARGE_BUTTON.pictures | null
): Promise<ButtonRead | null> => {
  if (look === null) {
    return null;
  }
  const text = await readCentred(game, USES_LINE);
  if (look === "broken") {
    return text === "BUTT0NBR0KE" ? { uses: null, broke: true } : null;
  }
  const uses = /^(\d+)USESLEFT$/.exec(text ?? "")?.[1];
  // Without uses it looks spent. So it does while the mouse is down on it
  return uses === undefined || (look === "whole") !== Number(uses) > 0
    ? null
    : { uses: Number(uses), broke: false };
};

const readAdditive = async (
  game: Pick<Game, "readText">
): Promise<number | null> => {
  const text = await readCentred(game, ADDITIVE_LINE);
  const percent = /^\+([\d,]+)%DMG$/.exec(text ?? "")?.[1];
  return shownNumber(percent ?? "")?.value ?? null;
};

const readCrowns = async (
  game: Pick<Game, "readText">,
  perCrown: number
): Promise<number | null> => {
  const { text } = await game.readText(CROWN_LINE.request);
  const shown = /^(\d+\.\d\d)x$/.exec(text)?.[1];
  return shown === undefined ? null : crownsOf(Number(shown), perCrown);
};

/** What is left of the Opponent's HP: after ATTACK it falls. */
export const readHp = async (
  game: Pick<Game, "readText">
): Promise<CountersRead["hp"]> => {
  const { places } = await game.readText(HP_LINE.request);
  if (places.length === 0) {
    return "none";
  }
  // Only the heart, or what else is behind the line, may not read
  const end = places.findLastIndex(({ text }) => text === "H") + 1;
  const start = places.findLastIndex(({ text }, i) => text === null && i < end);
  const line = places.slice(start + 1, end);
  const text = line.map((place) => place.text).join("");
  return text.endsWith("H") &&
    centredText({ places: line, text }, HP_LINE.centre) !== null
    ? shownNumber(text.slice(0, -1))
    : null;
};

/** The Hit so far, as before ATTACK. */
export const readHit = async (
  game: Pick<Game, "readText">
): Promise<ShownNumber | null> => {
  const text = await readCentred(game, HIT_LINE);
  return text?.endsWith("DmG") ? shownNumber(text.slice(0, -3)) : null;
};

/** What a kit does not have is not drawn, and reads as none. */
export const readCounters = async (
  game: Pick<Game, "readSlots" | "readText">,
  { kit }: GameSetup
): Promise<CountersRead> => {
  const { golden, crowns, button } = await readPlaces(game, {
    golden: goldenPlaces(kit),
    crowns: crownPlaces,
    button: [{ look: DEPTH_CHARGE_BUTTON, corner: BUTTON_CORNER }],
  });
  const hasCrowns = kit.blueCrownOdds > 0;
  return {
    goldenTiles: goldenLeft(
      golden.map(({ name }) => name),
      kit.goldenTiles
    ),
    button:
      kit.buttonUses > 0
        ? await readUses(game, button[0]!.name)
        : { uses: 0, broke: false },
    additive: kit.additives === null ? 0 : await readAdditive(game),
    blueCrowns: hasCrowns ? filledCrowns(crowns.map(({ name }) => name)) : 0,
    crowns: hasCrowns ? await readCrowns(game, kit.crownMultiplier) : 0,
    hp: await readHp(game),
  };
};
