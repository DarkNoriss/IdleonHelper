/**
 * A day of Alchemy: every job planned from one Save, and the liquid shared out
 * between them. Particle upgrades take first, then stored progress, Vials,
 * normal upgrades, and Cap and Rate last.
 *
 * It is a forecast to show and to start from: a Script plans each job again
 * from what it reads. Heavy, so it belongs in a worker (ADR 0014).
 */
import { type AlchemyData, CAULDRON_ORDER } from "@/types/alchemy";
import {
  type BuyPlan,
  type BuyWishes,
  DEFAULT_BUY_WISHES,
  materialStockOf,
  planMaterialUpgrades,
} from "./bubble-buys";
import { bubbleOrder, flatLevels } from "./bubble-order";
import {
  type CauldronPlan,
  cauldronDone,
  planCauldrons,
} from "./cauldron-jobs";
import { liquidCosts, vialPrice } from "./formulas";
import {
  MOST_LIQUID_A_CLICK,
  type OverflowPlan,
  planOverflow,
  planStoredLevels,
} from "./liquid-jobs";
import {
  type ParticlePlan,
  particleStockOf,
  planParticleUpgrades,
} from "./particle-upgrades";
import { type PayToWinPlan, planPayToWin } from "./pay-to-win";
import { type PostsPlan, planPosts } from "./posts";
import {
  type AttemptPlan,
  planVialAttempts,
  planVialLevels,
  type VialPlan,
} from "./vial-jobs";
import { VIALS } from "./vials";

export type AlchemyWishes = BuyWishes & {
  /** The most Pay 2 Win takes of a Game day's coins, in percent. */
  coinShare: number;
  /** How many characters go to each cauldron that is not done. */
  perCauldron: number;
  /** Whether liquid that would run over goes into Cap and Rate. */
  poursOverflow: boolean;
};

export const DEFAULT_ALCHEMY_WISHES: AlchemyWishes = {
  ...DEFAULT_BUY_WISHES,
  coinShare: 10,
  perCauldron: 1,
  // No click for it was seen in the game yet.
  poursOverflow: false,
};

/** What the Save does not say. */
export type SeenInGame = {
  /** null when the Save does not prove it. */
  particleUpgradesADay: number | null;
  coinsAtFirstLook: number | null;
  coinsSpentToday: number;
  /** The caps the game shows; the Save proves only least ones. */
  caps: readonly (number | null)[];
  hoursToNextLook: number;
  /** By the fourth tab. The Save can prove it on, never off. */
  sigilsCharge: boolean | null;
  /** Bubbles that a Script could not upgrade: only the normal upgrades leave
   *  them out, so what is kept for the Particle upgrades stays the same. */
  notNormal?: ReadonlySet<number>;
  /** Characters that keep their place, as the list does not tell theirs. */
  stays?: readonly number[];
};

/** What there is before anything of the game itself was seen. */
export const NOTHING_SEEN: SeenInGame = {
  particleUpgradesADay: null,
  coinsAtFirstLook: null,
  coinsSpentToday: 0,
  caps: [null, null, null, null],
  hoursToNextLook: 24,
  sigilsCharge: null,
};

export type DayPlan = {
  /** null when the Save does not say how many are left. */
  particles: ParticlePlan | null;
  stored: ReturnType<typeof planStoredLevels>;
  vials: VialPlan;
  attempts: AttemptPlan;
  normal: BuyPlan;
  overflow: OverflowPlan;
  cauldrons: CauldronPlan[];
  payToWin: PayToWinPlan;
  posts: PostsPlan;
};

type Pool = (number | null)[];

const take = (pool: Pool, taken: readonly number[]): Pool =>
  pool.map((held, i) => held && held - (taken[i] ?? 0));

/** What a list of upgrades takes of the four liquids. */
const takenBy = (
  upgrades: readonly { liquids: { liquid: number; amount: number }[] }[]
): number[] => {
  const taken = [0, 0, 0, 0];
  for (const { liquids } of upgrades) {
    for (const { liquid, amount } of liquids) {
      taken[liquid]! += amount;
    }
  }
  return taken;
};

/** The Bubbles after the Particle upgrades: one level each, which is the least
 *  one gives. */
const raisedBy = (
  levels: AlchemyData["bubbleLevels"],
  plan: ParticlePlan | null
): AlchemyData["bubbleLevels"] => {
  const raised = levels.map((row) => [...row]);
  for (const { bubble, level } of plan?.upgrades ?? []) {
    const row = raised[CAULDRON_ORDER.indexOf(bubble.cauldron)]!;
    row[bubble.indexInCauldron] = Math.max(
      row[bubble.indexInCauldron] ?? 0,
      level + 1
    );
  }
  return raised;
};

/** The most one level of a Bubble or a Vial on its way takes of each liquid. */
const dearestWanted = (
  alchemy: AlchemyData,
  wishes: AlchemyWishes
): number[] => {
  const dearest = [0, 0, 0, 0];
  const want = (liquid: number, amount: number) => {
    dearest[liquid] = Math.max(dearest[liquid]!, amount);
  };
  const { order } = bubbleOrder({
    ...wishes,
    levels: flatLevels(alchemy.bubbleLevels),
    levelsGiven: 1,
  });
  for (const { bubble, level } of order) {
    for (const { liquid, amount } of liquidCosts(bubble, level)) {
      want(liquid, amount);
    }
  }
  for (const { vial, liquid } of VIALS) {
    const price = vialPrice(alchemy.vialLevels[vial] ?? 0);
    if (price && !wishes.skippedVials.has(vial)) {
      want(liquid, price.liquid);
    }
  }
  return dearest;
};

export const planAlchemyDay = (
  alchemy: AlchemyData,
  wishes: AlchemyWishes,
  seen: SeenInGame
): DayPlan => {
  const { liquids, storage, uncountedStacks, buildingSalts } = alchemy;
  const particles = planParticleUpgrades(particleStockOf(alchemy), wishes);

  // Without knowing what Particle upgrades take, nothing is free.
  const held: Pool = liquids.map((liquid) =>
    liquid === "locked" ? 0 : particles && (liquid?.amount ?? null)
  );
  const afterParticles = take(held, takenBy(particles?.upgrades ?? []));

  const stored = planStoredLevels(liquids, afterParticles);
  const afterStored = [...afterParticles];
  for (const { liquid, clicks } of stored.clicks) {
    afterStored[liquid]! -= clicks * MOST_LIQUID_A_CLICK;
  }

  const vialStock = { storage, uncountedStacks, buildingSalts };
  const { left, ...vials } = planVialLevels(
    { ...vialStock, levels: alchemy.vialLevels, liquids: afterStored },
    wishes
  );

  const normalStock = materialStockOf(
    {
      ...alchemy,
      bubbleLevels: raisedBy(alchemy.bubbleLevels, particles),
      storage: left.storage,
      vialLevels: [...left.levels],
      // The first Particle upgrade uses up the tags held.
      discounts: particles?.upgrades.length
        ? { ...alchemy.discounts, tags: 0 }
        : alchemy.discounts,
    },
    seen.particleUpgradesADay,
    wishes
  );
  const normal = planMaterialUpgrades(
    {
      ...normalStock,
      liquids: left.liquids.map((amount, i) =>
        liquids[i] === "locked" ? "locked" : amount
      ),
    },
    seen.notNormal
      ? { ...wishes, skipped: new Set([...wishes.skipped, ...seen.notNormal]) }
      : wishes
  );

  const day = normalStock.particleLiquids;
  return {
    particles,
    stored,
    vials,
    attempts: planVialAttempts(
      { ...vialStock, levels: alchemy.vialLevels },
      alchemy.vialAttemptsLeft,
      wishes
    ),
    normal,
    overflow: planOverflow(liquids, {
      isOn: wishes.poursOverflow,
      left: normal.left.map((amount) => (amount === "locked" ? 0 : amount)),
      caps: seen.caps,
      hours: seen.hoursToNextLook,
      overflowLevel: alchemy.overflowLevel,
      dearest: dearestWanted(alchemy, wishes),
    }),
    cauldrons: planCauldrons(alchemy.cauldrons, alchemy.payToWin),
    payToWin: planPayToWin({
      levels: alchemy.payToWin,
      liquidsOpen: liquids.map((liquid) =>
        liquid === null ? null : liquid !== "locked"
      ),
      bestLevel: alchemy.payToWin.player.speed.highest,
      coins: alchemy.coins,
      coinsAtFirstLook: seen.coinsAtFirstLook,
      spentToday: seen.coinsSpentToday,
      coinShare: wishes.coinShare,
    }),
    posts: planPosts({
      workers: alchemy.workers,
      cauldrons: alchemy.cauldrons.map((cauldron, i) => ({
        done: cauldronDone(i, cauldron),
        places: cauldron.places,
      })),
      liquids: liquids.map((liquid, i) => {
        const amount = afterParticles[i] ?? null;
        return {
          open: liquid !== "locked" && liquid !== null,
          places: liquid === "locked" ? null : (liquid?.places ?? null),
          short: particles?.unused?.shortLiquids.includes(i) ?? false,
          holdsDay: amount === null || day === null ? null : amount >= day[i]!,
        };
      }),
      sigils: alchemy.sigils,
      sigilsCharge: seen.sigilsCharge ?? alchemy.sigilsCharge,
      perCauldron: wishes.perCauldron,
      stays: seen.stays,
    }),
  };
};
