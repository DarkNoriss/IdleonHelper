/**
 * What the Alchemy page shows of a day's plan, as plain rows. Worked out in a
 * worker (ADR 0014): planning weighs every Bubble many times over.
 */
import type { NotBought, BuyPlan } from "@/shared/alchemy/bubble-buys";
import { bubbleLabel } from "@/shared/alchemy/bubble-labels";
import {
  averageLevels,
  bubbleOrder,
  flatLevels,
  hasHighestValue,
  type LeftOutBubble,
  levelsGivenAt,
  type OrderedBubble,
} from "@/shared/alchemy/bubble-order";
import type { Bubble } from "@/shared/alchemy/bubbles";
import {
  type DayPlan,
  planAlchemyDay,
  type SeenInGame,
} from "@/shared/alchemy/day-plan";
import {
  bonusValue,
  canTakeParticles,
  liquidCosts,
  materialCostRange,
  PARTICLE_COST,
  particlePrice,
} from "@/shared/alchemy/formulas";
import type { ParticlePlan } from "@/shared/alchemy/particle-upgrades";
import { type AlchemySettings, wishesOf } from "@/shared/alchemy/settings";
import type { AlchemyData, BubbleDiscounts, Cauldron } from "@/types/alchemy";
import { readVials, uncountedItems, type VialsGlance } from "./jobs-glance";

export type Liquids = { liquid: number; amount: number }[];

/** How a Bubble's next upgrade is paid today, at the most. */
export type PaidWith =
  | { kind: "particles"; particles: number; liquids: Liquids }
  | { kind: "material"; item: string; amount: number; liquids: Liquids }
  | { kind: "liquids"; liquids: Liquids }
  /** The discounts the Save does not prove decide it. */
  | { kind: "unknown"; liquids: Liquids };

export type OrderRow = {
  flatIndex: number;
  name: string;
  cauldron: Cauldron;
  level: number;
  /** Of its highest value, 0 to 1. null when it has none. */
  share: number | null;
  shareAfterToday: number | null;
  /** What one more upgrade multiplies its value by. */
  gain: number;
  paid: PaidWith;
  why: OrderedBubble["why"];
};

export type LeftOutRow = {
  flatIndex: number;
  /** null for a Bubble the app does not know. */
  name: string | null;
  level: number | null;
  why: LeftOutBubble["why"];
};

/** All of a day's upgrades of one Bubble. */
export type RaisedRow = {
  flatIndex: number;
  name: string;
  upgrades: number;
  from: number;
  /** On average. */
  to: number;
  /** What its value is multiplied by. */
  gain: number;
  liquids: Liquids;
};

export type ParticlesGlance = {
  raised: (RaisedRow & { particles: number })[];
  unused: ParticlePlan["unused"];
};

export type NormalGlance = {
  raised: (RaisedRow & { material: { item: string; amount: number } | null })[];
  /** Bargain Tags, and what they take of liquid 2 and of liquid 3. */
  tags: number;
  tagsPrice: number;
  stopped: BuyPlan["stopped"];
  /** How many Bubbles are not bought for each reason, the most first. */
  notBought: { why: NotBought; count: number }[];
};

export type DayGlance = Pick<
  DayPlan,
  "posts" | "payToWin" | "cauldrons" | "stored" | "overflow" | "attempts"
> & {
  /** null when the Save does not say how many are left. */
  particles: ParticlesGlance | null;
  normal: NormalGlance;
  order: OrderRow[];
  leftOut: LeftOutRow[];
  vials: VialsGlance;
  /** Items to open the storage for once. */
  uncounted: string[];
};

export type DayJob = {
  readonly alchemy: AlchemyData;
  readonly settings: AlchemySettings;
};

/** The page has nothing from the game itself yet. */
const NOTHING_SEEN: SeenInGame = {
  particleUpgradesADay: null,
  coinsAtFirstLook: null,
  coinsSpentToday: 0,
  caps: [null, null, null, null],
  hoursToNextLook: 24,
  sigilsCharge: null,
};

/** Of a Bubble's highest value; null when it has none. */
export const shareOfHighest = (bubble: Bubble, level: number): number | null =>
  hasHighestValue(bubble)
    ? bonusValue(bubble, level) / bonusValue(bubble, Number.MAX_SAFE_INTEGER)
    : null;

const paidWith = (
  bubble: Bubble,
  level: number,
  discounts: BubbleDiscounts
): PaidWith => {
  const liquids = liquidCosts(bubble, level);
  if (bubble.material === null) {
    return { kind: "liquids", liquids };
  }
  const { least, most } = materialCostRange(bubble, level, discounts);
  if (canTakeParticles(bubble) && most >= PARTICLE_COST) {
    return least >= PARTICLE_COST
      ? {
          kind: "particles",
          particles: particlePrice(bubble, most) ?? 0,
          liquids,
        }
      : { kind: "unknown", liquids };
  }
  return {
    kind: "material",
    item: bubble.material.item,
    amount: most,
    liquids,
  };
};

const addLiquids = (sum: Liquids, more: Liquids): Liquids => {
  const total = sum.map((one) => ({ ...one }));
  for (const { liquid, amount } of more) {
    const same = total.find((one) => one.liquid === liquid);
    if (same) {
      same.amount += amount;
    } else {
      total.push({ liquid, amount });
    }
  }
  return total;
};

/** Plays upgrades on `levels`, which it changes, and adds them up by Bubble. */
const raisedBy = <T extends { bubble: Bubble; liquids: Liquids }>(
  upgrades: readonly T[],
  levels: (number | null)[],
  given: () => number
): (RaisedRow & { all: T[] })[] => {
  const rows = new Map<number, RaisedRow & { all: T[] }>();
  for (const upgrade of upgrades) {
    const { bubble, liquids } = upgrade;
    const { flatIndex } = bubble;
    const before = levels[flatIndex] ?? 0;
    const to = before + given();
    levels[flatIndex] = to;
    const row = rows.get(flatIndex);
    const from = row?.from ?? before;
    rows.set(flatIndex, {
      flatIndex,
      name: bubbleLabel(bubble),
      upgrades: (row?.upgrades ?? 0) + 1,
      from,
      to,
      gain: bonusValue(bubble, to) / bonusValue(bubble, from),
      liquids: addLiquids(row?.liquids ?? [], liquids),
      all: [...(row?.all ?? []), upgrade],
    });
  }
  return [...rows.values()];
};

const sum = (numbers: readonly number[]): number =>
  numbers.reduce((total, one) => total + one, 0);

const countReasons = (
  notBought: BuyPlan["notBought"]
): NormalGlance["notBought"] =>
  [...Map.groupBy(notBought, ({ why }) => why)]
    .map(([why, all]) => ({ why, count: all.length }))
    .sort((a, b) => b.count - a.count);

export const readDay = ({ alchemy, settings }: DayJob): DayGlance => {
  const wishes = wishesOf(settings);
  const plan = planAlchemyDay(alchemy, wishes, {
    ...NOTHING_SEEN,
    // As if the day began with this Save.
    coinsAtFirstLook: alchemy.coins,
  });
  const { extraLevels, discounts } = alchemy;
  const now = flatLevels(alchemy.bubbleLevels);
  const start = { levels: now, extraLevels };
  const after = [...now];

  const byParticles = raisedBy(plan.particles?.upgrades ?? [], after, () =>
    levelsGivenAt(after, start, "particle")
  );
  const byMaterial = raisedBy(plan.normal.upgrades, after, () =>
    levelsGivenAt(after, start, "normal")
  );

  const { order, leftOut } = bubbleOrder({
    ...wishes,
    levels: now,
    levelsGiven: averageLevels(extraLevels.least, "particle"),
  });
  return {
    particles: plan.particles && {
      raised: byParticles.map(({ all, ...row }) => ({
        ...row,
        particles: sum(all.map(({ particles }) => particles)),
      })),
      unused: plan.particles.unused,
    },
    normal: {
      raised: byMaterial.map(({ all, ...row }) => ({
        ...row,
        material: all[0]!.material && {
          item: all[0]!.material.item,
          amount: sum(all.map(({ material }) => material?.amount ?? 0)),
        },
      })),
      tags: sum(plan.normal.upgrades.map(({ tags }) => tags)),
      tagsPrice: sum(plan.normal.upgrades.map((one) => one.tagsPrice)),
      stopped: plan.normal.stopped,
      notBought: countReasons(plan.normal.notBought),
    },
    order: order.map(({ bubble, level, why }) => {
      const paid = paidWith(bubble, level, discounts);
      const given = averageLevels(
        extraLevels.least,
        paid.kind === "particles" ? "particle" : "normal"
      );
      return {
        flatIndex: bubble.flatIndex,
        name: bubbleLabel(bubble),
        cauldron: bubble.cauldron,
        level,
        share: shareOfHighest(bubble, level),
        shareAfterToday: shareOfHighest(bubble, after[bubble.flatIndex]!),
        gain: bonusValue(bubble, level + given) / bonusValue(bubble, level),
        paid,
        why,
      };
    }),
    leftOut: leftOut
      .filter(({ why }) => why !== "placeholder")
      .map(({ flatIndex, bubble, why }) => ({
        flatIndex,
        name: bubble && bubbleLabel(bubble),
        level: now[flatIndex] ?? null,
        why,
      })),
    posts: plan.posts,
    payToWin: plan.payToWin,
    cauldrons: plan.cauldrons,
    stored: plan.stored,
    overflow: plan.overflow,
    vials: readVials(alchemy, plan.vials, wishes.keep),
    uncounted: uncountedItems(alchemy, plan),
    attempts: plan.attempts,
  };
};
