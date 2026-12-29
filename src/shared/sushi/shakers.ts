/**
 * When the Cook Script uses the stacked Shakers (#242, #222): after the Bursts, Salt on
 * a full Board (never inside a Burst: it is one Combo of its own), Pepper on
 * any full Board, then the park, then Saffron (it pays hours of bucks at the
 * parked Board's rate). At most one use of each per Cycle; uses never expire,
 * so a backlog is spread over Cycles (#222). With Shake N' Bake a use adds
 * fuel past the cap, which the station clips unless Overtuned Fuel is owned:
 * a use waits for room for 10 h of fuel, unless the cap never holds that
 * much or a week of uses has stacked up.
 *
 * The Record hold (#252) and the Fill hold move Salt and Pepper right before
 * a held full Board's Burst: the Cook Script runs `shakersAfterBursts` there, and not
 * again after the Bursts. A held Burst leaves Slots empty, so a Fill-hold
 * Cycle never ends on a full Board (#244: Pepper never went). Pepper leaves
 * the Board's Tiers and labels as they are (seen live).
 *
 * @see docs/game-data/sushi-station.md (Shakers)
 */
import {
  SUSHI_UPGRADE,
  upgradeOwned,
  upgradeQTY,
} from "@/parsers/sushi-station-formulas";
import { type Board, TOP_TIER } from "./board";
import { emptySlots, fuelGen, type StationModel } from "./optimizer";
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
  /** The Board after the Bursts (Salt, Pepper) or after the park (Saffron). */
  readonly board: Board;
  /** Uses left: the panel's counts for the Cook Script, the Save's for the Advisor. */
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

const isUse = (x: ShakerUse | ShakerHold): x is ShakerUse => "decision" in x;

export type ShakersAfterBursts = {
  readonly uses: readonly ShakerUse[];
  readonly held: readonly ShakerHold[];
  /** Fuel after the uses' expected Shake N' Bake fuel. */
  readonly fuel: number;
};

/** Salt, then Pepper, on the Board after the Bursts. */
export const shakersAfterBursts = (
  inputs: ShakerInputs
): ShakersAfterBursts => {
  const uses: ShakerUse[] = [];
  const held: ShakerHold[] = [];
  let fuel = inputs.fuel.fuel;
  for (const kind of ["salt", "pepper"] as const) {
    if (!inputs.owned[kind]) {
      continue;
    }
    const left = inputs.uses[kind];
    if (left < 1) {
      held.push({ kind, reason: `no ${NAME[kind]} use left` });
      continue;
    }
    const choice =
      kind === "salt"
        ? saltUse(inputs.board, left, inputs.discovery)
        : pepperUse(inputs.board, left, inputs.discovery);
    if (!isUse(choice)) {
      held.push(choice);
      continue;
    }
    const wait = fuelHold(kind, left, { ...inputs.fuel, fuel });
    if (wait !== null) {
      held.push({ kind, reason: wait });
      continue;
    }
    uses.push(choice);
    fuel = Math.min(inputs.fuel.cap, fuel + shakerFuel(inputs.fuel));
  }
  return { uses, held, fuel };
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
  const left = inputs.uses.saffron;
  if (left < 1) {
    return {
      kind: "hold",
      hold: { kind: "saffron", reason: "no Saffron use left" },
    };
  }
  const wait = fuelHold("saffron", left, inputs.fuel);
  if (wait !== null) {
    return { kind: "hold", hold: { kind: "saffron", reason: wait } };
  }
  return {
    kind: "use",
    use: {
      kind: "saffron",
      decision: "use Saffron",
      reason: `Saffron (${left} left) on the parked Board: it pays hours of bucks at the parked Board's rate`,
    },
  };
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
