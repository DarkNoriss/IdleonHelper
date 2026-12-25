/**
 * What a cauldron's full bars go into: a Boost, or the next Bubble.
 * @see docs/game-data/alchemy.md#cauldrons
 */
import {
  CAULDRON_ORDER,
  type PayToWin,
  type SavedCauldron,
} from "@/types/alchemy";
import { BUBBLES_IN_CAULDRON } from "./bubbles";
import { bonusValue } from "./formulas";
import type { JobState } from "./job";

export type BoostKind = "speed" | "luck" | "cost" | "extra";

export const HIGHEST_BOOST = 170;

/** The part of what the next Bubble is expected to take that a Boost may cost.
 *  The best of those tried (#642). */
const BOOST_SHARE = 0.03;

const EARLY_BARS = [0.01, 0.15, 0.75, 5, 20];

/** The progress one click takes, by the Bubbles found in the cauldron. */
export const barOf = (bubblesFound: number): number =>
  EARLY_BARS[bubblesFound] ??
  1 + (3 * (bubblesFound - 3)) ** 2.2 * 1.3 ** (bubblesFound - 3);

/** What a Boost takes from a level to the next. `boostReq` is the level of its
 *  Pay 2 Win upgrade. */
export const boostPrice = (level: number, boostReq: number): number => {
  const next = level + 1;
  const off = bonusValue({ curve: "decay", x1: 70, x2: 100 }, boostReq) / 100;
  return Math.floor(
    1 + (1.5 * next) ** 1.6 * 1.073 ** next * 2 * Math.max(0.05, 1 - off)
  );
};

/** The chance of one bar to find the next Bubble, from 0 to 1. The talent of
 *  the character being played can make it more. */
export const newBubbleChance = ({
  bubblesFound: found,
  luck,
  newBubble,
  ivory,
}: {
  bubblesFound: number;
  luck: number;
  /** The level of its Pay 2 Win upgrade. */
  newBubble: number;
  ivory: boolean;
}): number => {
  const percent =
    ((139 * 0.73 ** (found + 1)) / Math.max(0.1 * found + 1, 1)) *
    (1 + 0.05 * luck) *
    bonusValue({ curve: "decayMulti", x1: 2.5, x2: 100 }, newBubble) *
    (ivory ? 1.5 : 1);
  return Math.min(1, percent / 100);
};

export type CauldronPlan = JobState<
  "allFoundAndBoosted" | "unread" | "barNotFull"
> & {
  cauldron: number;
  /** What the next bar goes into. Work it out again after it. */
  next: "newBubble" | BoostKind | null;
  /** The full bars that wait. */
  bars: number | null;
};

/** Whether a cauldron has nothing left to brew: every Bubble found and all four
 *  Boosts at the highest level. null when the Save does not say. */
export const cauldronDone = (
  cauldron: number,
  saved: SavedCauldron
): boolean | null => {
  const boosts = [saved.speed, saved.luck, saved.cost, saved.extra];
  if (
    saved.bubblesFound !== null &&
    saved.bubblesFound < BUBBLES_IN_CAULDRON[cauldron]!
  ) {
    return false;
  }
  if (boosts.some(({ level }) => level !== null && level < HIGHEST_BOOST)) {
    return false;
  }
  return saved.bubblesFound === null ||
    boosts.some(({ level }) => level === null)
    ? null
    : true;
};

const planCauldron = (
  cauldron: number,
  saved: SavedCauldron,
  paid: PayToWin["cauldrons"][number]
): CauldronPlan => {
  const { bubblesFound: found, progress } = saved;
  const bars =
    found === null || progress === null
      ? null
      : Math.floor(progress / barOf(found));
  const stop = (
    state: CauldronPlan["state"],
    because: CauldronPlan["because"]
  ): CauldronPlan => ({ cauldron, state, because, next: null, bars });
  if (cauldronDone(cauldron, saved)) {
    return stop("done", "allFoundAndBoosted");
  }
  const levelOf = ({ level }: { level: number | "locked" | null }) =>
    level === "locked" ? 0 : level;
  const boostReq = levelOf(paid.boostReq);
  const newBubble = levelOf(paid.newBubble);
  if (found === null || boostReq === null || newBubble === null) {
    return stop("unknown", "unread");
  }
  const missing = found < BUBBLES_IN_CAULDRON[cauldron]!;
  // Cost waits until all are found: it brings no Bubble nearer.
  const kinds: BoostKind[] = missing
    ? ["speed", "extra", "luck"]
    : ["speed", "extra", "luck", "cost"];
  let cheapest: { kind: BoostKind; price: number } | null = null;
  for (const kind of kinds) {
    const { level, progress: paidIn } = saved[kind];
    if (level === null || paidIn === null) {
      return stop("unknown", "unread");
    }
    const price = boostPrice(level, boostReq) - paidIn;
    if (
      level < HIGHEST_BOOST &&
      (cheapest === null || price < cheapest.price)
    ) {
      cheapest = { kind, price };
    }
  }
  const next = missing
    ? cheapest !== null &&
      cheapest.price <= BOOST_SHARE * expectedFor(saved, found, newBubble)
      ? cheapest.kind
      : "newBubble"
    : cheapest!.kind;
  return bars === null
    ? stop("unknown", "unread")
    : bars < 1
      ? { ...stop("nothingToDo", "barNotFull"), next }
      : { cauldron, state: "todo", because: null, next, bars };
};

/** The progress the next Bubble is expected to take. */
const expectedFor = (
  { luck, places }: SavedCauldron,
  bubblesFound: number,
  newBubble: number
): number =>
  barOf(bubblesFound) /
  newBubbleChance({
    bubblesFound,
    luck: luck.level!,
    newBubble,
    ivory: (places ?? 0) > 2,
  });

/** What the next bar of each cauldron goes into. */
export const planCauldrons = (
  cauldrons: readonly SavedCauldron[],
  payToWin: PayToWin
): CauldronPlan[] =>
  CAULDRON_ORDER.map((_, i) =>
    planCauldron(i, cauldrons[i]!, payToWin.cauldrons[i]!)
  );
