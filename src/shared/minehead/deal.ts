/**
 * How a Turn of a Minehead game is dealt, and what a click on the grid does.
 * Two ways to deal with the same odds: `dealGrid` lays out every tile in the
 * game's own order, and `dealSafeTile` makes up one tile when it is revealed,
 * which is all a simulated game needs and many times faster.
 */
import {
  DEPTH_CHARGE,
  FIRST_ADDITIVE,
  FIRST_MULTIPLIER,
  type GameKit,
  JACKPOT,
  type MineheadGame,
  MINUS_ONE,
  pressButton,
  revealTile,
  saveFromDepthCharge,
  squareMaySave,
  type Steps,
  takeDepthCharge,
  type Turn,
} from "./game";

/** Random numbers in [0, 1), as `seeded` makes them. */
export type Random = () => number;

/** Of the multipliers and of the additives. */
const LAST_KIND = 9;

const dealNumber = (
  { numbers, hasMinusOne }: GameKit,
  random: Random
): number => {
  const { from, more, highest } = numbers;
  let value = Math.floor(1 + Math.min(from + random(), highest));
  for (let n = 0; n < 17 && value <= highest && random() < more; n++) {
    value++;
  }
  return hasMinusOne && random() < 1 / 5000 ? MINUS_ONE : value;
};

/** Which of the multipliers or additives, from 0. The first step up goes
 *  past the highest one bought: a fault of the game. */
const dealKind = ({ from, more, highest }: Steps, random: Random): number => {
  let kind = Math.floor(from + random());
  for (let n = 0; n < 9 && kind + 1 < highest && random() < more; n++) {
    kind++;
  }
  return Math.min(LAST_KIND, kind);
};

// ── A whole grid ────────────────────────────────────────────────────────────

export type GridTile = {
  /** The number in the game's picture of it, 0 a Depth Charge. */
  tile: number;
  blueCrown: boolean;
  golden: boolean;
  revealed: boolean;
  /** Square 166 saved from this Depth Charge. */
  saved: boolean;
};

/** The tiles of a Turn, row by row.
 *  @param goldenTiles - How many can still be used in this game. */
export const dealGrid = (
  kit: GameKit,
  goldenTiles: number,
  random: Random
): GridTile[] => {
  const tiles = Array.from({ length: kit.tiles }, () =>
    dealNumber(kit, random)
  );
  for (let i = 0; i < tiles.length; i++) {
    if (kit.multipliers !== null && random() < kit.multipliers.odds) {
      tiles[i] = FIRST_MULTIPLIER + dealKind(kit.multipliers, random);
    }
    if (random() < kit.jackpotOdds && !tiles.includes(JACKPOT)) {
      tiles[i] = JACKPOT;
    }
    if (kit.additives !== null && random() < kit.additives.odds) {
      tiles[i] = FIRST_ADDITIVE + dealKind(kit.additives, random);
    }
  }
  for (let n = 0; n < kit.depthCharges; n++) {
    let at = pick(tiles.length, random);
    while (tiles[at] === DEPTH_CHARGE) {
      at = pick(tiles.length, random);
    }
    tiles[at] = DEPTH_CHARGE;
  }
  let left = goldenTiles;
  return tiles.map((tile) => {
    const safe = tile !== DEPTH_CHARGE;
    const blueCrown = safe && random() < kit.blueCrownOdds;
    const golden = safe && left > 0 && random() < goldenOdds(kit, random);
    left -= golden ? 1 : 0;
    return { tile, blueCrown, golden, revealed: false, saved: false };
  });
};

const pick = (count: number, random: Random): number =>
  Math.floor(random() * count);

/** The chance of a safe tile to be marked golden, drawn anew for each. */
const goldenOdds = ({ goldenTiles, tiles }: GameKit, random: Random): number =>
  // Up to 5 the 2 is always more: then the draw changes nothing
  (goldenTiles <= 5 ? 2 : Math.max(2, (0.12 + 0.28 * random()) * goldenTiles)) /
  tiles;

/** What a click on a tile did. After "life" the Turn is over. */
export type Clicked = "safe" | "saved" | "block" | "life" | "nothing";

/** Clicks the tile at this place. */
export const clickTile = (
  kit: GameKit,
  game: MineheadGame,
  grid: GridTile[],
  at: number,
  random: Random
): Clicked => {
  const clicked = grid[at]!;
  if (clicked.tile === DEPTH_CHARGE && !clicked.revealed) {
    const outcome = clickDepthCharge(kit, game, random, clicked.saved);
    clicked.saved ||= outcome === "saved";
    clicked.revealed = outcome !== "saved";
    return outcome;
  }
  // Also a click on a revealed tile is the Turn's first
  game.turn.clicked = true;
  if (clicked.revealed) {
    return "nothing";
  }
  revealOnGrid(kit, game, grid, clicked, random);
  return "safe";
};

const revealOnGrid = (
  kit: GameKit,
  game: MineheadGame,
  grid: GridTile[],
  tile: GridTile,
  random: Random
): void => {
  tile.revealed = true;
  revealTile(game, tile.tile, tile);
  if (tile.tile !== JACKPOT) {
    return;
  }
  for (let n = 0; n < kit.jackpotTiles; n++) {
    const hidden = grid.filter(
      ({ tile: kind, revealed }) => kind !== DEPTH_CHARGE && !revealed
    );
    if (hidden.length === 0) {
      return;
    }
    revealOnGrid(kit, game, grid, hidden[pick(hidden.length, random)]!, random);
  }
};

/** Clicks the button that shows a Depth Charge; false when nothing came. */
export const clickButton = (
  game: MineheadGame,
  grid: GridTile[],
  random: Random
): boolean => {
  const hidden = grid.filter(
    ({ tile, revealed }) => tile === DEPTH_CHARGE && !revealed
  );
  if (game.buttonUses <= 0 || game.turn.buttonBroke || hidden.length === 0) {
    return false;
  }
  const shown = hidden[pick(hidden.length, random)]!;
  shown.revealed = true;
  pressOnDepthCharge(game, random, shown.saved);
  return true;
};

// ── What chance decides on a Depth Charge ───────────────────────────────────

const SQUARE_166_ODDS = 0.6;

/** A click on a hidden Depth Charge.
 *  @param known - Whether square 166 saved from it before. */
export const clickDepthCharge = (
  kit: GameKit,
  game: MineheadGame,
  random: Random,
  known = false
): "saved" | "block" | "life" => {
  const maySave = squareMaySave(game);
  game.turn.clicked = true;
  if (maySave && random() < SQUARE_166_ODDS) {
    saveFromDepthCharge(game);
    return "saved";
  }
  return takeDepthCharge(kit, game, known);
};

/** The button shows a hidden Depth Charge, and may break.
 *  @param known - As with `clickDepthCharge`. */
export const pressOnDepthCharge = (
  game: MineheadGame,
  random: Random,
  known = false
): void => {
  const odds = Math.min(0.7, 0.2 + 0.15 * game.turn.buttonPresses);
  pressButton(game, random() < odds, known);
};

// ── Only what is revealed ───────────────────────────────────────────────────

/** How many Golden Tiles a new Turn marks. */
export const markGolden = (
  kit: GameKit,
  goldenTiles: number,
  random: Random
): number => {
  let marked = 0;
  for (let n = kit.depthCharges; n < kit.tiles && marked < goldenTiles; n++) {
    if (random() < goldenOdds(kit, random)) {
      marked++;
    }
  }
  return marked;
};

/** The next safe tile of a Turn, given what it has shown. */
export const dealSafeTile = (
  kit: GameKit,
  turn: Turn,
  random: Random
): number => {
  if (kit.jackpotShare > 0 && !turn.hadJackpot) {
    // Each place is as likely to have the Turn's Jackpot, and the safe tiles
    // seen so far did not.
    const { jackpotShare } = kit;
    if (random() < jackpotShare / (1 - turn.safe * jackpotShare)) {
      return JACKPOT;
    }
  }
  if (kit.additives !== null && random() < kit.additives.odds) {
    return FIRST_ADDITIVE + dealKind(kit.additives, random);
  }
  if (kit.multipliers !== null && random() < kit.multipliers.odds) {
    return FIRST_MULTIPLIER + dealKind(kit.multipliers, random);
  }
  return dealNumber(kit, random);
};
