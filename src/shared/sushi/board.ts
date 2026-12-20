/**
 * The Sushi Station Board (ADR 0009): 120 positions (15 x 8, row-major),
 * each locked or a Slot with a Plate holding nothing, a Tier or an
 * Unreadable sushi, plus the 15 Fires. Tiers are the 1-based numbers on the
 * Tier labels (the Save stores `Tier - 1`).
 *
 * @see docs/game-data/sushi-station.md
 */
import { SUSHI_UPGRADE, upgradeOwned } from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";

export const COLUMNS = 15;
export const ROWS = 8;
export const POSITIONS = COLUMNS * ROWS;
export const TOP_TIER = 64;

/** A Tier, `null` for an empty Slot, or `"unreadable"` for an Unreadable Slot. */
export type Sushi = number | null | "unreadable";

export type Position =
  | { readonly kind: "locked" }
  | {
      readonly kind: "slot";
      /** The Plate as the Save codes it (`Sushi[1][i]`, 0 regular, 1 Hot). */
      readonly plate: number;
      readonly sushi: Sushi;
    };

export type Board = {
  readonly positions: readonly Position[];
  /** One Fire per column, as the Save codes it (`Sushi[3]`). */
  readonly fires: readonly number[];
};

/** Rules defaults not yet observed live; a wrong one shows up as a disagreement on screen. */
export const DEFAULT_WIND_CAP = 25;
export const TIER_LIMIT_OFFSET = 6;

export type SushiContext = {
  readonly highestTierEver: number;
  readonly windOwned: boolean;
  readonly comboMeterOwned: boolean;
  /** Most sushi one Wind chain lifts. */
  readonly windCap: number;
  readonly topTier: number;
};

export const defaultContext = (
  highestTierEver: number,
  owned: { wind?: boolean; comboMeter?: boolean } = {}
): SushiContext => ({
  highestTierEver,
  windOwned: owned.wind ?? true,
  comboMeterOwned: owned.comboMeter ?? true,
  windCap: DEFAULT_WIND_CAP,
  topTier: TOP_TIER,
});

/** The highest Tier a Merge may be of for the Wind to start a chain. */
export const tierLimit = (context: SushiContext): number =>
  context.highestTierEver - TIER_LIMIT_OFFSET;

/** A Slot's name in log lines: its 0-based row and column (`r0c5`). */
export const slotName = (at: number): string =>
  `r${Math.floor(at / COLUMNS)}c${at % COLUMNS}`;

export const position = (row: number, column: number): number =>
  row * COLUMNS + column;

export const sushiAt = (board: Board, at: number): Sushi | undefined => {
  const p = board.positions[at];
  return p?.kind === "slot" ? p.sushi : undefined;
};

/** A copy of the Board with the sushi at each given Slot replaced. */
export const withSushi = (
  board: Board,
  changes: ReadonlyMap<number, Sushi>
): Board => {
  const positions = board.positions.slice();
  for (const [i, sushi] of changes) {
    const p = positions[i];
    if (sushi !== undefined && p?.kind === "slot") {
      positions[i] = { ...p, sushi };
    }
  }
  return { fires: board.fires, positions };
};

/** The token suffix of each Plate code: none (regular), `h` Hot, `c` Cold, `m` Milktoast. */
const PLATE_SUFFIXES: readonly string[] = ["", "h", "c", "m"];

/**
 * Parses a Board written one row per string, tokens separated by spaces:
 * a Tier number, `.` an empty Slot, `?` an Unreadable Slot, `#` a locked
 * position. A Slot token may end in `h` for a Hot Plate (`60h`, `.h`), `c`
 * for a Cold one or `m` for a Milktoast one. Missing rows and columns are
 * locked; Fires default to 0.
 */
export const parseBoard = (
  rows: readonly string[],
  fires: readonly number[] = Array.from({ length: COLUMNS }, () => 0)
): Board => {
  const positions: Position[] = Array.from({ length: POSITIONS }, () => ({
    kind: "locked",
  }));
  rows.forEach((line, row) => {
    const tokens = line.trim().split(/\s+/).filter(Boolean);
    if (tokens.length > COLUMNS) {
      throw new Error(`row ${row} has ${tokens.length} positions`);
    }
    tokens.forEach((raw, column) => {
      if (raw === "#") {
        return;
      }
      const suffix = PLATE_SUFFIXES.indexOf(raw.at(-1) ?? "");
      const plate = suffix > 0 ? suffix : 0;
      const token = suffix > 0 ? raw.slice(0, -1) : raw;
      const sushi: Sushi =
        token === "." ? null : token === "?" ? "unreadable" : Number(token);
      if (typeof sushi === "number" && !Number.isInteger(sushi)) {
        throw new Error(`bad token ${raw} at row ${row}`);
      }
      positions[position(row, column)] = {
        kind: "slot",
        plate,
        sushi,
      };
    });
  });
  return { positions, fires };
};

/** The Board as `parseBoard` reads it, trailing all-locked rows dropped. */
export const formatBoard = (board: Board): string[] => {
  const rows: string[] = [];
  for (let row = 0; row < ROWS; row++) {
    const tokens: string[] = [];
    for (let column = 0; column < COLUMNS; column++) {
      const p = board.positions[position(row, column)]!;
      if (p.kind === "locked") {
        tokens.push("#");
        continue;
      }
      const s =
        p.sushi === null ? "." : p.sushi === "unreadable" ? "?" : `${p.sushi}`;
      tokens.push(`${s}${PLATE_SUFFIXES[p.plate] ?? ""}`);
    }
    rows.push(tokens.join(" "));
  }
  while (
    rows.length > 0 &&
    rows
      .at(-1)!
      .split(" ")
      .every((t) => t === "#")
  ) {
    rows.pop();
  }
  return rows;
};

/**
 * The Board as the Save stores it: `Sushi[0]` (0-based Tier, -1 for none),
 * `Sushi[1]` (Plate, -1 for a locked position) and `Sushi[3]` (Fires).
 */
export const boardFromSave = (save: {
  readonly tiers: readonly number[];
  readonly plates: readonly number[];
  readonly fires: readonly number[];
}): Board => ({
  fires: Array.from({ length: COLUMNS }, (_, i) => save.fires[i] ?? 0),
  positions: Array.from({ length: POSITIONS }, (_, i): Position => {
    const plate = save.plates[i] ?? -1;
    if (plate < 0) {
      return { kind: "locked" };
    }
    const t = save.tiers[i] ?? -1;
    return { kind: "slot", plate, sushi: t < 0 ? null : t + 1 };
  }),
});

/**
 * The station with a read Board laid over the Save's (#277): the Save trails
 * the screen by minutes, so after a Burst or a Consolidation its Board still
 * holds the old sushi. Each position takes the read's Plate and sushi; an
 * Unreadable Slot keeps the Save's Tier (none if the Save has it empty).
 * The Fires are the Board's. A Tier on the Board past the Save's unique
 * sushi counts as made, with every Tier below it (`Sushi[5]`).
 */
export const stationWithBoard = (
  station: SushiStationData,
  board: Board
): SushiStationData => {
  const raw = (
    Array.isArray(station.rawSushiData) ? station.rawSushiData : []
  ) as readonly unknown[];
  const saved = (index: number): number[] =>
    Array.isArray(raw[index]) ? [...(raw[index] as number[])] : [];
  const savedTiers = saved(0);
  const tiers = savedTiers.slice();
  const plates = saved(1);
  board.positions.forEach((p, i) => {
    if (p.kind === "locked") {
      tiers[i] = -1;
      plates[i] = -1;
      return;
    }
    plates[i] = p.plate;
    tiers[i] =
      p.sushi === null
        ? -1
        : p.sushi === "unreadable"
          ? (savedTiers[i] ?? -1)
          : p.sushi - 1;
  });
  const highest = Math.max(0, ...tiers.map((t) => t + 1));
  const discovery = saved(5);
  for (let t = 0; t < highest; t++) {
    if ((discovery[t] ?? -1) < 0) {
      discovery[t] = 0;
    }
  }
  const sushi = [...raw];
  sushi[0] = tiers;
  sushi[1] = plates;
  sushi[3] = [...board.fires];
  sushi[5] = discovery;
  return { ...station, rawSushiData: sushi };
};

/**
 * The rules context from the Save: Heat of the East Wind and Combo Meter
 * owned from `Sushi[2]`, the highest Tier ever from `Sushi[5]` (consecutive
 * Tiers made from Tier 1), raised by a higher Tier on `board` if given.
 */
export const contextFromSave = (
  save: {
    readonly upgrades: readonly number[];
    readonly discovery: readonly number[];
  },
  board?: Board
): SushiContext => {
  let unique = 0;
  while ((save.discovery[unique] ?? -1) >= 0) {
    unique++;
  }
  return defaultContext(Math.max(unique, board ? highestOn(board) : 0), {
    wind: upgradeOwned(save.upgrades, SUSHI_UPGRADE.heatOfTheEastWind),
    comboMeter: upgradeOwned(save.upgrades, SUSHI_UPGRADE.comboMeter),
  });
};

/** The highest readable Tier on the Board, 0 when it holds none. */
export const highestOn = (board: Board): number =>
  board.positions.reduce(
    (best, p) =>
      p.kind === "slot" && typeof p.sushi === "number"
        ? Math.max(best, p.sushi)
        : best,
    0
  );

/** One position where a read Board and a Prediction differ. */
export type BoardDifference = {
  readonly position: number;
  readonly read: Sushi | "locked";
  readonly predicted: Sushi | "locked";
};

const contentAt = (board: Board, at: number): Sushi | "locked" => {
  const p = board.positions[at];
  return p === undefined || p.kind === "locked" ? "locked" : p.sushi;
};

/** Every position whose sushi (or lock) differs between `read` and `predicted`. */
export const boardDiff = (read: Board, predicted: Board): BoardDifference[] => {
  const diff: BoardDifference[] = [];
  for (let at = 0; at < POSITIONS; at++) {
    const r = contentAt(read, at);
    const p = contentAt(predicted, at);
    if (r !== p) {
      diff.push({ position: at, read: r, predicted: p });
    }
  }
  return diff;
};
