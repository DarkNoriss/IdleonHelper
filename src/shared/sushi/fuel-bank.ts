/**
 * The Fuel bank (ADR 0052): what a bigger fuel cap is worth to a held Cycle.
 * The fuel on hand when a fill starts pays its first Cooks with no wait, so
 * a cap level is worth the fill time it saves, until the bank pays for the
 * whole fill. Only with Heat of the East Wind and no Cook rate budget, where
 * the Cook Script is under the Fill hold (the term knows no Priority or Cook tier
 * setting: under Push tier it buys the cap too, and it prices the Cook tier
 * the pick would take).
 *
 * @see docs/adr/0052-the-shop-buys-fuel-cap-until-the-bank-pays-the-fill.md
 */
import {
  fuelCapacity,
  knowledgeBonusTotals,
} from "@/parsers/sushi-station-formulas";
import type { SushiStationData } from "@/types/sushi-station";
import { type CycleHistory, saveBoard } from "./knowledge-rate";
import {
  cookTierOnBar,
  cookTierPick,
  fuelCost,
  lnRatio,
  stationModelFromSave,
  windPaceOf,
} from "./optimizer";
import type { UpgradeTerm } from "./upgrades";

/** What the Fuel bank needs to know of a held Cycle (one held Burst). */
export type HeldCycle = {
  /** Cooks a Cycle: what the fill has to pay for. */
  readonly cooks: number;
  /** Seconds a Cycle outside the fill's wait: the bank fills meanwhile. */
  readonly otherSeconds: number;
};

/** A held Cycle with no summaries to count from: soak 12's (ADR 0052). */
export const DEFAULT_HELD_CYCLE: HeldCycle = { cooks: 60, otherSeconds: 110 };

/** The last held Cycles counted, and the fewest that beat the default. */
const HELD_CYCLES_COUNTED = 10;
const HELD_CYCLES_NEEDED = 3;

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/**
 * The held Cycle of the recent Cycle summaries: the medians of the last ones
 * that played a held Burst and know their fill's wait, so one long shop
 * visit does not move it. The default when there are too few.
 */
export const heldCycleOf = (history?: CycleHistory): HeldCycle => {
  const held = (history?.summaries ?? [])
    .flatMap((s) =>
      s.result === "done" &&
      s.consolidation != null &&
      s.fillWaitMs != null &&
      s.cooks > 0
        ? [
            {
              end: s.end,
              cooks: s.cooks,
              otherSeconds: (s.end - s.start - s.fillWaitMs) / 1000,
            },
          ]
        : []
    )
    .sort((a, b) => b.end - a.end)
    .slice(0, HELD_CYCLES_COUNTED);
  return held.length < HELD_CYCLES_NEEDED
    ? DEFAULT_HELD_CYCLE
    : {
        cooks: median(held.map((c) => c.cooks)),
        otherSeconds: median(held.map((c) => c.otherSeconds)),
      };
};

/**
 * Seconds a held Cycle takes at a fuel cap: its time outside the fill, plus
 * the wait for the fuel the bank does not hold (`genPerSecond` the fill's).
 */
export const heldCycleSeconds = (
  cycle: HeldCycle,
  fuel: {
    readonly cost: number;
    readonly cap: number;
    readonly genPerSecond: number;
  }
): number => {
  const bank = Math.min(fuel.cap, fuel.genPerSecond * cycle.otherSeconds);
  const short = Math.max(0, cycle.cooks * fuel.cost - bank);
  return cycle.otherSeconds + short / fuel.genPerSecond;
};

/**
 * Fuel cap: `ln` of the Cycles an hour a bigger cap adds. Only the cap is
 * compared: the generation and the Cook tier stay at the levels before the
 * pick, so a Fastburn row (scored in Progress/hr) is not counted twice. 0
 * once the bank pays for the fill, without the Wind and in the limited mode.
 */
export const fuelCapTerm = (
  station: SushiStationData,
  history?: CycleHistory
): UpgradeTerm => {
  const cycle = heldCycleOf(history);
  const board = saveBoard(station);
  const knowledge = knowledgeBonusTotals(station.rawSushiData);
  const stats = (station.rawSushiData as readonly (readonly unknown[])[])[4];
  const onBar = cookTierOnBar(Number(stats?.[4] ?? 0));
  const capAt = (levels: readonly number[]): number =>
    fuelCapacity(
      [...levels],
      station.doubledUpgrades,
      knowledge,
      station.hasBundleV
    );
  return {
    label: "Fuel cap",
    gain: (before, after) => {
      const cap = capAt(before);
      const bigger = capAt(after);
      if (bigger === cap) {
        return 0;
      }
      const model = stationModelFromSave({
        ...station,
        upgradeLevels: [...before],
      });
      const pace = windPaceOf(model, board, onBar);
      if (pace === null || pace.budget != null || !(pace.fuelGen > 0)) {
        return 0;
      }
      const fuel = {
        cost: fuelCost(cookTierPick(model, pace, onBar).tier),
        genPerSecond: pace.fuelGen / 3600,
      };
      return lnRatio(
        heldCycleSeconds(cycle, { ...fuel, cap }),
        heldCycleSeconds(cycle, { ...fuel, cap: bigger })
      );
    },
  };
};
