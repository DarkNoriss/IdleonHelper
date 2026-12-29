/**
 * When one use of a stacked Shaker gains something (#222, #242): `shakerNow`
 * judges one kind on a Board as it is. Salt and Pepper go on a full Board only,
 * and never inside a Burst: Salt is one Combo of its own. Saffron pays hours of
 * bucks at the Board's rate. With Shake N' Bake a use adds fuel past the cap,
 * which the station clips unless Overtuned Fuel is owned: a use waits for room
 * for 10 h of fuel, unless the cap never holds that much or a week of uses has
 * stacked up.
 *
 * `shakerOnFilled` is what the Spice Script does with it (ADR 0120): for Salt
 * and Pepper it Cooks the Board full first, as Cook leaves few sushi on it. The
 * Dashboard alerts and the Advisor go by the same function.
 *
 * @see docs/game-data/sushi-station.md (Shakers)
 */
import {
  SUSHI_UPGRADE,
  upgradeOwned,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import { type Board, TOP_TIER } from "./board";
import {
  cookedFull,
  emptySlots,
  fuelCost,
  fuelGen,
  type StationModel,
} from "./optimizer";
import { SALT_UNIQUE_CAP, type SaltPrediction, salt } from "./rules";

export type ShakerKind = "salt" | "pepper" | "saffron";

/** Where the Save counts each Shaker's uses (`Sushi[4][n]`). */
export const SHAKER_STAT = { salt: 5, pepper: 6, saffron: 7 } as const;

export const SHAKER_KINDS: readonly ShakerKind[] = [
  "salt",
  "pepper",
  "saffron",
];

/** A use's fuel bonus needs this many hours of room under the cap. */
export const SHAKER_FUEL_HOURS = 10;
/** Uses stacked this high are spent even without fuel room (a week of daily uses). */
export const SHAKER_BACKLOG = 7;
/** Salt waits when fewer lifts than this are expected. */
export const SALT_MIN_EXPECTED_LIFTS = 1;

const NAME: Readonly<Record<ShakerKind, string>> = {
  salt: "Salt",
  pepper: "Pepper",
  saffron: "Saffron",
};

export const shakerName = (kind: ShakerKind): string => NAME[kind];

export type ShakerFuel = {
  readonly fuel: number;
  readonly cap: number;
  /** Fuel per hour. */
  readonly gen: number;
  /** Shake N' Bake's quantity `Q(20)`: 1 h of fuel per use, 10 h with `Q` % chance. */
  readonly shakeNBake: number;
  readonly overtuned: boolean;
};

export type ShakerInputs = {
  /** The Board the use lands on. */
  readonly board: Board;
  /** Uses left: the panel's counts for the Spice Script, else the Save's. */
  readonly uses: Readonly<Record<ShakerKind, number>>;
  readonly owned: Readonly<Record<ShakerKind, boolean>>;
  /** `Sushi[5]`: per Tier, -1 never made, 0 made, 1 Perfecto. */
  readonly discovery: readonly number[];
  readonly fuel: ShakerFuel;
};

export type ShakerUse = {
  readonly kind: ShakerKind;
  /** "use Salt" etc. */
  readonly decision: string;
  readonly reason: string;
  /** Salt's expected-value Prediction. */
  readonly salt?: SaltPrediction;
};

export type ShakerHold = { readonly kind: ShakerKind; readonly reason: string };

/** Tiers made in a row from Tier 1 (`UniqueSushi`). */
export const uniqueSushi = (discovery: readonly number[]): number => {
  let n = 0;
  while (n < discovery.length && (discovery[n] ?? -1) >= 0) {
    n++;
  }
  return n;
};

/** The highest 1-based Tier Salt lifts for sure. */
export const saltCutTier = (unique: number): number =>
  Math.min(unique, SALT_UNIQUE_CAP) - 8 + 1;

/** Expected fuel one use adds (0 without Shake N' Bake). */
export const shakerFuel = (f: ShakerFuel): number =>
  f.shakeNBake < 1 ? 0 : f.gen * (1 + 9 * Math.min(1, f.shakeNBake / 100));

/** Why a use waits for fuel room, or null when it may go. */
const fuelHold = (
  kind: ShakerKind,
  uses: number,
  f: ShakerFuel
): string | null => {
  const need = SHAKER_FUEL_HOURS * f.gen;
  if (
    f.shakeNBake < 1 ||
    f.overtuned ||
    f.cap - f.fuel >= need ||
    f.cap < need ||
    uses >= SHAKER_BACKLOG
  ) {
    return null;
  }
  const hours = f.gen > 0 ? (f.cap - f.fuel) / f.gen : Infinity;
  return `${NAME[kind]} waits: Shake N' Bake adds 1 h of fuel (10 h at ${f.shakeNBake} %) and the cap has room for ${hours.toFixed(1)} h (${Math.round(f.fuel)} of ${Math.round(f.cap)}); Overtuned Fuel is not owned`;
};

/** Salt on this Board, or why it waits (fuel aside). */
export const saltUse = (
  board: Board,
  uses: number,
  discovery: readonly number[]
): ShakerUse | ShakerHold => {
  const empty = emptySlots(board);
  if (empty > 0) {
    return {
      kind: "salt",
      reason: `Salt waits for a full Board: ${empty} Slot${empty === 1 ? "" : "s"} empty`,
    };
  }
  const unique = uniqueSushi(discovery);
  const cut = saltCutTier(unique);
  const prediction = salt(board, unique);
  const lifts = prediction.lifts.filter((l) => l.from < TOP_TIER);
  const expected = lifts.reduce((sum, l) => sum + l.chance, 0);
  if (expected < SALT_MIN_EXPECTED_LIFTS) {
    return {
      kind: "salt",
      reason: `Salt waits: under ${SALT_MIN_EXPECTED_LIFTS} lift expected, as no sushi on the Board is at or below Tier ${cut}`,
    };
  }
  const sure = lifts.filter((l) => l.chance === 1).length;
  return {
    kind: "salt",
    decision: "use Salt",
    reason: `Salt (${uses} left) on the full Board: ${sure} sushi at or below Tier ${cut} lift for sure, ${expected.toFixed(1)} lifts expected, one Combo of its own worth about ${Math.round(prediction.expectedComboScore)}`,
    salt: prediction,
  };
};

/** The non-Perfecto pieces on the Board: one Perfecto roll each. */
export const pepperRolls = (
  board: Board,
  discovery: readonly number[]
): number[] =>
  board.positions.flatMap((p) =>
    p.kind === "slot" &&
    typeof p.sushi === "number" &&
    discovery[p.sushi - 1] !== 1
      ? [p.sushi]
      : []
  );

const pepperUse = (
  board: Board,
  uses: number,
  discovery: readonly number[]
): ShakerUse | ShakerHold => {
  const empty = emptySlots(board);
  if (empty > 0) {
    return {
      kind: "pepper",
      reason: `Pepper waits for a full Board: ${empty} Slot${empty === 1 ? "" : "s"} empty`,
    };
  }
  const rolls = pepperRolls(board, discovery);
  if (rolls.length === 0) {
    return {
      kind: "pepper",
      reason: "Pepper waits: every Tier on the Board is Perfecto already",
    };
  }
  const tiers = [...new Set(rolls)].sort((a, b) => a - b);
  return {
    kind: "pepper",
    decision: "use Pepper",
    reason: `Pepper (${uses} left) on the full Board: ${rolls.length} roll${rolls.length === 1 ? "" : "s"} for a Perfecto on Tier${tiers.length === 1 ? "" : "s"} ${tiers.join(", ")}`,
  };
};

/** Saffron pays by what the sushi on the Board earn an hour. */
const saffronUse = (board: Board, uses: number): ShakerUse | ShakerHold =>
  board.positions.some((p) => p.kind === "slot" && p.sushi !== null)
    ? {
        kind: "saffron",
        decision: "use Saffron",
        reason: `Saffron (${uses} left): it pays hours of bucks at the Board's rate, the most while the Board is organized`,
      }
    : {
        kind: "saffron",
        reason: "Saffron waits: no sushi on the Board earns bucks",
      };

export const isUse = (x: ShakerUse | ShakerHold): x is ShakerUse =>
  "decision" in x;

/** One use of `kind` on this Board now, or why it waits. */
export const shakerNow = (
  kind: ShakerKind,
  { board, uses, owned, discovery, fuel }: ShakerInputs
): ShakerUse | ShakerHold => {
  if (!owned[kind]) {
    return { kind, reason: `the ${NAME[kind]} Shaker is not owned` };
  }
  const left = uses[kind];
  if (left < 1) {
    return { kind, reason: `no ${NAME[kind]} use left` };
  }
  const choice =
    kind === "salt"
      ? saltUse(board, left, discovery)
      : kind === "pepper"
        ? pepperUse(board, left, discovery)
        : saffronUse(board, left);
  if (!isUse(choice)) {
    return choice;
  }
  const wait = fuelHold(kind, left, fuel);
  return wait === null ? choice : { kind, reason: wait };
};

/** The Board with what fills it, for `shakerOnFilled`. */
export type ShakerFillInputs = Omit<ShakerInputs, "fuel"> & {
  /** Fuel now. */
  readonly fuel: number;
  /** The Tier Cook cooks. */
  readonly cookTier: number;
  /** The fuel rule's inputs with `fuel` left on a Board. */
  readonly fuelOn: (board: Board, fuel: number) => ShakerFuel;
};

/** One use of `kind` once the fuel on hand filled the Board with Cooks, or why
 *  it waits. Saffron needs no full Board, so it is judged as the Board is. */
export const shakerOnFilled = (
  kind: ShakerKind,
  { fuel, cookTier, fuelOn, ...inputs }: ShakerFillInputs
): ShakerUse | ShakerHold => {
  const { board, owned, uses } = inputs;
  const cooks = kind === "saffron" ? 0 : emptySlots(board);
  const cost = fuelCost(cookTier);
  if (cooks > 0 && owned[kind] && uses[kind] >= 1 && fuel < cooks * cost) {
    return {
      kind,
      reason: `${NAME[kind]} waits for a full Board: the fuel is there for ${Math.floor(fuel / cost)} of the ${cooks} Cook${cooks === 1 ? "" : "s"} of Tier ${cookTier} that fill it`,
    };
  }
  const filled = cooks === 0 ? board : cookedFull(board, cookTier);
  const choice = shakerNow(kind, {
    ...inputs,
    board: filled,
    fuel: fuelOn(filled, fuel - cooks * cost),
  });
  return cooks === 0
    ? choice
    : {
        ...choice,
        reason: choice.reason.replace(
          "on the full Board",
          `on the Board once ${cooks} Cook${cooks === 1 ? "" : "s"} of Tier ${cookTier} fill${cooks === 1 ? "s" : ""} it`
        ),
      };
};

/** Saffron on the parked Board; null when not owned. */
export const saffronAfterPark = (
  inputs: ShakerInputs
):
  | { readonly kind: "use"; readonly use: ShakerUse }
  | { readonly kind: "hold"; readonly hold: ShakerHold }
  | null => {
  if (!inputs.owned.saffron) {
    return null;
  }
  const choice = shakerNow("saffron", inputs);
  return isUse(choice)
    ? { kind: "use", use: choice }
    : { kind: "hold", hold: choice };
};

/** What the Shakers' fuel rule needs (Shake N' Bake, Overtuned Fuel). */
export const shakerFuelOf = (
  levels: readonly number[],
  doubled: readonly number[],
  model: StationModel,
  board: Board,
  fuel: number
): ShakerFuel => ({
  fuel,
  cap: model.fuelCap,
  gen: fuelGen(model, board),
  shakeNBake: upgradeQTY(SUSHI_UPGRADE.shakeNBake, levels, doubled),
  overtuned: upgradeOwned(levels, SUSHI_UPGRADE.overtunedFuel),
});

/** Which Shakers the upgrade levels own. */
export const shakersOwned = (
  levels: readonly number[]
): Record<ShakerKind, boolean> => ({
  salt: upgradeOwned(levels, SUSHI_UPGRADE.salt),
  pepper: upgradeOwned(levels, SUSHI_UPGRADE.pepper),
  saffron: upgradeOwned(levels, SUSHI_UPGRADE.saffron),
});
