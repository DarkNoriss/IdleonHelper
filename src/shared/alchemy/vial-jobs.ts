/**
 * The Vials: every level that can be paid, the cheapest first, and the item for
 * the day's Vial attempts. The 100M of ADR 0100 does not hold for them.
 * @see docs/game-data/alchemy.md#vials
 */
import { HIGHEST_VIAL, vialPrice } from "./formulas";
import type { JobState } from "./job";
import {
  type Kept,
  type Materials,
  type TakingStops,
  takingStops,
  without,
} from "./materials";
import { VIALS, type Vial } from "./vials";

export type VialWishes = {
  /** By the place in `VIALS`. */
  skippedVials: ReadonlySet<number>;
  keep: Kept;
};

export type VialStock = Materials & {
  levels: readonly (number | null)[];
  /** What this job may take of the four liquids. */
  liquids: readonly (number | null)[];
};

export type VialLevel = {
  vial: Vial;
  /** Before it. */
  level: number;
  material: number;
  liquid: number;
};

export type VialNotPaid = {
  vial: Vial;
  why: TakingStops | "tooLittleLiquid" | "skipped";
};

export type VialPlan = JobState<
  "allHighest" | "noneFound" | "notPayable" | "levelsUnread"
> & {
  levels: VialLevel[];
  /** The found ones below the highest level that get no more of it. */
  notPaid: VialNotPaid[];
};

/** By item, what the next level takes of each Vial that is on its way: found,
 *  not at the highest level and not skipped. */
export const nextVialPrices = (
  levels: readonly (number | null)[],
  { skippedVials }: VialWishes
): Record<string, number> =>
  Object.fromEntries(
    VIALS.flatMap(({ vial, item }) => {
      const price = vialPrice(levels[vial] ?? 0);
      return price && !skippedVials.has(vial) ? [[item, price.material]] : [];
    })
  );

const whyNotPaid = (
  { vial, item, liquid }: Vial,
  price: { material: number; liquid: number },
  stock: VialStock,
  { skippedVials, keep }: VialWishes
): VialNotPaid["why"] | null => {
  if (skippedVials.has(vial)) {
    return "skipped";
  }
  const held = stock.liquids[liquid] ?? null;
  return (
    takingStops(item, price.material, stock, keep) ??
    (held === null ? "unknown" : held < price.liquid ? "tooLittleLiquid" : null)
  );
};

export const planVialLevels = (
  start: VialStock,
  wishes: VialWishes
): VialPlan & { left: VialStock } => {
  const plan: VialLevel[] = [];
  let stock = start;
  for (;;) {
    const notPaid: VialNotPaid[] = [];
    let next: VialLevel | null = null;
    for (const vial of VIALS) {
      const level = stock.levels[vial.vial] ?? null;
      const price = level === null ? null : vialPrice(level);
      if (level === null || price === null) {
        continue;
      }
      const why = whyNotPaid(vial, price, stock, wishes);
      if (why !== null) {
        notPaid.push({ vial, why });
      } else if (next === null || price.material < next.material) {
        next = { vial, level, ...price };
      }
    }
    if (next === null) {
      return {
        ...stateOfLevels(plan, notPaid, stock.levels),
        levels: plan,
        notPaid,
        left: stock,
      };
    }
    plan.push(next);
    stock = afterLevel(stock, next);
  }
};

const afterLevel = (
  stock: VialStock,
  { vial, level, material, liquid }: VialLevel
): VialStock => ({
  ...stock,
  levels: stock.levels.with(vial.vial, level + 1),
  liquids: stock.liquids.map((held, i) =>
    held !== null && i === vial.liquid ? held - liquid : held
  ),
  storage: without(stock.storage, vial.item, material),
});

const stateOfLevels = (
  plan: VialLevel[],
  notPaid: VialNotPaid[],
  levels: VialStock["levels"]
): JobState<NonNullable<VialPlan["because"]>> => {
  if (plan.length > 0) {
    return { state: "todo", because: null };
  }
  if (VIALS.some(({ vial }) => (levels[vial] ?? null) === null)) {
    return { state: "unknown", because: "levelsUnread" };
  }
  if (notPaid.length > 0) {
    return { state: "nothingToDo", because: "notPayable" };
  }
  return levels.some((level) => level === HIGHEST_VIAL)
    ? { state: "done", because: "allHighest" }
    : { state: "notUnlocked", because: "noneFound" };
};

// ── Vial attempts ───────────────────────────────────────────────────────────

export type AttemptPlan = JobState<
  | "allFound"
  | "noAttemptsLeft"
  | "noItemHeld"
  | "attemptsUnread"
  | "itemsUnread"
> & {
  /** What to drop, the best first: the next one is for when it is found. */
  items: { vial: Vial; held: number }[];
  attemptsLeft: number | null;
  /** Not found yet, and its item is not there to drop. */
  missing: Vial[];
};

/** The items for the day's Vial attempts: the best chance first, and at the
 *  same chance the one held most. Each drop takes one. */
export const planVialAttempts = (
  stock: Omit<VialStock, "liquids">,
  attemptsLeft: number | null,
  { skippedVials, keep }: VialWishes
): AttemptPlan => {
  const missing: Vial[] = [];
  const items: AttemptPlan["items"] = [];
  let unread = false;
  let toFind = false;
  for (const vial of VIALS) {
    const level = stock.levels[vial.vial] ?? null;
    unread ||= level === null;
    if (level !== 0) {
      continue;
    }
    toFind = true;
    if (skippedVials.has(vial.vial)) {
      continue;
    }
    const stops = takingStops(vial.item, 1, stock, keep);
    unread ||= stops === "unknown";
    if (stops === null) {
      items.push({ vial, held: stock.storage![vial.item]! });
    } else {
      missing.push(vial);
    }
  }
  items.sort((a, b) => b.vial.chance - a.vial.chance || b.held - a.held);
  const stop = (
    state: JobState<never>["state"],
    because: NonNullable<AttemptPlan["because"]>
  ): AttemptPlan => ({ state, because, items: [], attemptsLeft, missing });
  if (!toFind) {
    return unread ? stop("unknown", "itemsUnread") : stop("done", "allFound");
  }
  if (attemptsLeft === null) {
    return stop("unknown", "attemptsUnread");
  }
  if (attemptsLeft < 1) {
    return stop("nothingToDo", "noAttemptsLeft");
  }
  if (items.length === 0) {
    return unread
      ? stop("unknown", "itemsUnread")
      : stop("nothingToDo", "noItemHeld");
  }
  return { state: "todo", because: null, items, attemptsLeft, missing };
};
