/**
 * The Cap and Rate levels of the liquids: what stored progress already pays,
 * then only liquid that would run over.
 * @see docs/game-data/alchemy.md#liquids
 */
import type { SavedLiquid } from "@/types/alchemy";
import type { JobState } from "./job";

export type LiquidUpgrade = "cap" | "rate";

/** One click raises an upgrade by up to so many levels. */
export const LEVELS_A_CLICK = 25;
/** The game takes one liquid when the button is released, and one more when it
 *  sees it held before that: which of the two a click does cannot be chosen. */
export const MOST_LIQUID_A_CLICK = 2;

/** What the level after `level` takes, of a Cap or a Rate alike. */
export const liquidLevelPrice = (level: number): number =>
  Math.floor(1.6 + (1.25 * (level + 1)) ** 1.8);

/** The stored progress after a click that brought the levels up to `to`: at
 *  least so much, by the one liquid that is sure to have gone into it. */
export const progressAfter = (
  { level, progress }: { level: number; progress: number },
  to: number,
  clicks = 1
): number => {
  let left = progress + clicks;
  for (let paid = level; paid < to; paid++) {
    left -= liquidLevelPrice(paid);
  }
  return Math.max(0, left);
};

export type StoredClick = {
  liquid: number;
  upgrade: LiquidUpgrade;
  /** The levels its stored progress pays for. */
  levels: number;
  /** `MOST_LIQUID_A_CLICK` each at the most. */
  clicks: number;
};

const LEVEL_OF = { cap: "capLevel", rate: "rateLevel" } as const;
const UPGRADES: readonly LiquidUpgrade[] = ["cap", "rate"];

type Liquids = readonly (SavedLiquid | "locked" | null)[];

const open = (liquids: Liquids): { liquid: number; saved: SavedLiquid }[] =>
  liquids.flatMap((saved, liquid) =>
    saved === null || saved === "locked" ? [] : [{ liquid, saved }]
  );

/** The clicks that cost next to nothing and bring levels already paid. `free` is
 *  what this job may take of each liquid; null is not known. */
export const planStoredLevels = (
  liquids: Liquids,
  free: readonly (number | null)[]
): JobState<"noneStored" | "tooLittleFree" | "freeUnread" | "unread"> & {
  clicks: StoredClick[];
} => {
  const clicks: StoredClick[] = [];
  const left = [...free];
  let unread = liquids.includes(null);
  /** Levels are paid, but no click for them can be. */
  let isFreeUnread = false;
  let isTooLittle = false;
  for (const { liquid, saved } of open(liquids)) {
    for (const upgrade of UPGRADES) {
      const { level, progress } = saved[LEVEL_OF[upgrade]];
      if (level === null || progress === null) {
        unread = true;
        continue;
      }
      let levels = 0;
      let rest = progress;
      while (rest >= liquidLevelPrice(level + levels)) {
        rest -= liquidLevelPrice(level + levels);
        levels++;
      }
      if (levels === 0) {
        continue;
      }
      const mayTake = left[liquid] ?? null;
      if (mayTake === null) {
        isFreeUnread = true;
        continue;
      }
      const needed = Math.min(
        Math.ceil(levels / LEVELS_A_CLICK),
        Math.floor(mayTake / MOST_LIQUID_A_CLICK)
      );
      if (needed > 0) {
        left[liquid] = mayTake - needed * MOST_LIQUID_A_CLICK;
        clicks.push({ liquid, upgrade, levels, clicks: needed });
      } else {
        isTooLittle = true;
      }
    }
  }
  return {
    clicks,
    ...(clicks.length > 0
      ? { state: "todo", because: null }
      : unread
        ? { state: "unknown", because: "unread" }
        : isFreeUnread
          ? { state: "unknown", because: "freeUnread" }
          : {
              state: "nothingToDo",
              because: isTooLittle ? "tooLittleFree" : "noneStored",
            }),
  };
};

/** The percent of liquid over the cap that the Equinox upgrade turns into
 *  progress, by its level. */
const OVERFLOW_A_LEVEL = 9;
/** From this percent on the overflow is left to it. */
const OVERFLOW_ENOUGH = 50;

export type Overflow = {
  /** Whether the player lets it be spent. */
  isOn: boolean;
  /** After all other jobs. */
  left: readonly (number | null)[];
  /** The real caps, as the game shows them; null while only a least one is
   *  known. */
  caps: readonly (number | null)[];
  /** How long until the next look. */
  hours: number;
  overflowLevel: number | null;
  /** The most that anything wanted takes of each liquid at once. */
  dearest: readonly number[];
};

export type OverflowPlan = JobState<
  | "equinoxTakesIt"
  | "switchedOff"
  | "nothingRunsOver"
  | "capUnread"
  | "equinoxUnread"
> & {
  spends: { liquid: number; upgrade: LiquidUpgrade; amount: number }[];
};

/** Liquid that would run over until the next look, and nothing else. */
export const planOverflow = (
  liquids: Liquids,
  { isOn, left, caps, hours, overflowLevel, dearest }: Overflow
): OverflowPlan => {
  if (OVERFLOW_A_LEVEL * (overflowLevel ?? 0) >= OVERFLOW_ENOUGH) {
    return { state: "nothingToDo", because: "equinoxTakesIt", spends: [] };
  }
  if (!isOn) {
    return { state: "nothingToDo", because: "switchedOff", spends: [] };
  }
  if (overflowLevel === null) {
    return { state: "unknown", because: "equinoxUnread", spends: [] };
  }
  const spends: OverflowPlan["spends"] = [];
  let unread = liquids.includes(null);
  for (const { liquid, saved } of open(liquids)) {
    const cap = caps[liquid] ?? null;
    const held = left[liquid] ?? null;
    if (cap === null || held === null) {
      unread = true;
      continue;
    }
    const over = Math.floor(held + saved.rate.atLeast * hours - cap);
    const amount = Math.min(over, Math.floor(held));
    if (amount > 0) {
      const upgrade = dearest[liquid]! > cap ? "cap" : "rate";
      spends.push({ liquid, upgrade, amount });
    }
  }
  return spends.length > 0
    ? { state: "todo", because: null, spends }
    : unread
      ? { state: "unknown", because: "capUnread", spends }
      : { state: "nothingToDo", because: "nothingRunsOver", spends };
};
