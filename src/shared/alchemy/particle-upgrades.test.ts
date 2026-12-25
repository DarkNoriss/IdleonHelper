import { describe, expect, it } from "bun:test";
import type { AlchemyData, Range } from "@/types/alchemy";
import { type BubbleWishes, DEFAULT_BUBBLE_WISHES } from "./bubble-order";
import {
  dayOfParticleLiquids,
  type ParticleStock,
  particleStockOf,
  particlesBlockedBy,
  planParticleUpgrades,
} from "./particle-upgrades";
import { levelsOf, placeOf } from "./testing/bubble-levels";

const known = (percent: number): Range => ({ least: percent, most: percent });
const FULL_PRICE = {
  bargain: [known(0), known(0), known(0), known(0)],
  costBoost: [known(0), known(0), known(0), known(0)],
  barleyBrew: known(0),
  undevelopedCosts: known(0),
  tags: 0,
  achievement: false,
};

/** Plenty of everything, at the full price, one level an upgrade. */
const stock = (
  found: Record<string, number | null>,
  more: Partial<ParticleStock> = {}
): ParticleStock => ({
  levels: levelsOf(found),
  extraLevels: known(0),
  discounts: FULL_PRICE,
  upgradesLeft: 50,
  particles: 1e9,
  liquids: [1e6, 1e6, 1e6, 1e6],
  ...more,
});

const plan = (
  from: ParticleStock,
  wishes: BubbleWishes = DEFAULT_BUBBLE_WISHES
) => {
  const { upgrades, unused } = planParticleUpgrades(from, wishes)!;
  const counts: Record<string, number> = {};
  for (const { bubble } of upgrades) {
    counts[bubble.name] = (counts[bubble.name] ?? 0) + 1;
  }
  return { upgrades, counts, unused };
};
const blocked = (from: ParticleStock) =>
  particlesBlockedBy(from, DEFAULT_BUBBLE_WISHES);

/** At the highest price, 1e9 of the material: 10,794 particles and liquid 4 at
 *  28, and 208 particles and liquid 1 at 152. The dear one grows most. */
const DEAR_AND_CHEAP = { "Dmg Of The Sun": 400, "Warriors Rule": 3000 };

describe("the day's Particle upgrades", () => {
  it("go down the Bubble order, worked out again after each", () => {
    // The first catches up with the second, then both get one.
    const { upgrades, unused } = plan(
      stock(
        { "Penny Of Strength": 400, "Dream Of Ironfish": 401 },
        { upgradesLeft: 3 }
      )
    );
    expect(upgrades.map(({ level }) => level)).toEqual([400, 401, 401]);
    expect(upgrades[0]?.bubble.name).toBe("Penny Of Strength");
    expect(unused).toBeNull();
  });

  it("say what each takes", () => {
    const [first] = plan(stock(DEAR_AND_CHEAP)).upgrades;
    expect(first).toMatchObject({
      bubble: { name: "Dmg Of The Sun" },
      particles: 10_794,
      liquids: [{ liquid: 3, amount: 28 }],
    });
  });

  it("go to a Bubble goal before the others, and no further than it", () => {
    const wishes = {
      goals: [{ flatIndex: placeOf("Call Me Bob"), level: 402 }],
      skipped: new Set<number>(),
    };
    const { counts } = plan(
      stock({ "Call Me Bob": 400, ...DEAR_AND_CHEAP }, { upgradesLeft: 5 }),
      wishes
    );
    expect(counts).toEqual({ "Call Me Bob": 2, "Dmg Of The Sun": 3 });
  });

  it("count with the levels Laaarrrryyyy gives, more after each of its own", () => {
    // 96% at level 400: 1.95 levels on average, then 96.09%: 1.96.
    const { upgrades } = plan(
      stock({ Laaarrrryyyy: 400 }, { extraLevels: known(96), upgradesLeft: 3 })
    );
    expect(upgrades.map(({ level }) => Number(level.toFixed(6)))).toEqual([
      400, 401.95, 403.91,
    ]);
  });
});

describe("when something is short", () => {
  it("a dear Bubble leaves enough for all the others", () => {
    // The example of #639: two dear ones would leave 8 unused.
    expect(plan(stock(DEAR_AND_CHEAP, { particles: 30_000 }))).toMatchObject({
      counts: { "Dmg Of The Sun": 1, "Warriors Rule": 49 },
      unused: null,
    });
  });

  it("liquid counts too", () => {
    // It lets the cheap one have 10, so 2 of the 12 must be dear ones.
    expect(
      plan(
        stock(DEAR_AND_CHEAP, {
          upgradesLeft: 12,
          particles: 24_000,
          liquids: [1600, 0, 0, 1e6],
        })
      )
    ).toMatchObject({
      counts: { "Dmg Of The Sun": 2, "Warriors Rule": 10 },
      unused: null,
    });
    // Same liquid: 22 for each of the first, which grows more, 152 for the
    // other.
    expect(
      plan(
        stock(
          { "Warriors Rule": 3000, "Hearty Diggy": 400 },
          { upgradesLeft: 7, liquids: [160, 0, 0, 0] }
        )
      ).unused
    ).toBeNull();
  });

  it("as many as possible are used, the cheapest first", () => {
    expect(plan(stock(DEAR_AND_CHEAP, { particles: 1000 }))).toMatchObject({
      counts: { "Warriors Rule": 4 },
      unused: { count: 46, because: "tooFewParticles" },
    });
    // 208 particles and 152 liquid, or 324 and 22 of the same liquid.
    expect(
      plan(
        stock(
          { "Warriors Rule": 3000, "Hearty Diggy": 400 },
          { upgradesLeft: 8, liquids: [160, 0, 0, 0] }
        )
      )
    ).toMatchObject({
      counts: { "Hearty Diggy": 7 },
      unused: { count: 1, because: "tooLittleLiquid", shortLiquids: [0] },
    });
  });

  it("an empty liquid closes only its own Bubbles", () => {
    expect(
      plan(stock(DEAR_AND_CHEAP, { liquids: [1e6, 0, 0, 0] })).counts
    ).toEqual({ "Warriors Rule": 50 });
  });

  it("a Bubble outside the order stays outside", () => {
    expect(plan(stock({ "Call Me Bob": 400 }))).toMatchObject({
      upgrades: [],
      unused: { count: 50, because: "noOpenBubble" },
    });
  });
});

describe("the Bubbles that are open", () => {
  // Its price passes 1e8 at level 99 and 1e9 at 128 (#633).
  it("cost 1e8 of their material or more", () => {
    expect(blocked(stock({ "Bappity Boopity": 98 }))).toBe("noOpenBubble");
    expect(blocked(stock({ "Bappity Boopity": 99 }))).toBeNull();
  });

  it("are not paid in Bits, a World 6 item or liquids only", () => {
    expect(blocked(stock({ "Spear Powah": 3000, "Farquad Force": 3000 }))).toBe(
      "noOpenBubble"
    );
    expect(
      particlesBlockedBy(stock({ "Grind Time": 3000 }), {
        goals: [{ flatIndex: placeOf("Grind Time"), level: 4000 }],
        skipped: new Set(),
      })
    ).toBe("noOpenBubble");
  });

  it("are counted with the Bargain Tags held, until the first upgrade", () => {
    const tagged = { discounts: { ...FULL_PRICE, tags: 8 }, upgradesLeft: 2 };
    expect(blocked(stock({ "Bappity Boopity": 110 }, tagged))).toBe(
      "noOpenBubble"
    );
    const { upgrades } = plan(
      stock({ "Bappity Boopity": 110, "Warriors Rule": 3000 }, tagged)
    );
    expect(upgrades.map(({ bubble }) => bubble.name)).toEqual([
      "Warriors Rule",
      "Bappity Boopity",
    ]);
  });
});

describe("why not one can be used", () => {
  it("is what stops the cheapest open Bubble", () => {
    const short = (particles: number, liquids: number[]) =>
      blocked(stock(DEAR_AND_CHEAP, { particles, liquids }));
    expect(short(5000, [0, 0, 0, 1e6])).toBe("tooLittleLiquid");
    expect(short(100, [0, 0, 0, 1e6])).toBe("tooFewParticles");
    expect(short(208, [152, 0, 0, 0])).toBeNull();
    expect(short(207, [152, 0, 0, 0])).toBe("tooFewParticles");
    expect(short(208, [151, 0, 0, 0])).toBe("tooLittleLiquid");
  });

  it("is nothing when none are left", () => {
    expect(blocked(stock({}, { upgradesLeft: 0 }))).toBeNull();
    expect(plan(stock({}, { upgradesLeft: 0 }))).toMatchObject({
      upgrades: [],
      unused: null,
    });
  });

  it("is unknown while the Save does not prove it", () => {
    const halfOff = { ...FULL_PRICE, barleyBrew: { least: 0, most: 50 } };
    const unknownBubble = levelsOf({});
    unknownBubble[34] = 7;
    for (const from of [
      stock(DEAR_AND_CHEAP, { upgradesLeft: null }),
      stock(DEAR_AND_CHEAP, { particles: null }),
      stock(DEAR_AND_CHEAP, { liquids: [null, 0, 0, 0] }),
      stock({ Shimmeron: null }),
      stock({ "Bappity Boopity": 100 }, { discounts: halfOff }),
      stock({}, { levels: unknownBubble }),
    ]) {
      expect(blocked(from)).toBe("unknown");
    }
  });

  it("is known where what is unknown changes nothing", () => {
    expect(
      blocked(stock(DEAR_AND_CHEAP, { particles: null, liquids: [0, 0, 0, 0] }))
    ).toBe("tooLittleLiquid");
    expect(
      blocked(
        stock(DEAR_AND_CHEAP, {
          particles: 5000,
          liquids: [1e6, null, null, 0],
        })
      )
    ).toBeNull();
  });

  it("never plans on what may not be there", () => {
    expect(
      planParticleUpgrades(
        stock({}, { upgradesLeft: null }),
        DEFAULT_BUBBLE_WISHES
      )
    ).toBeNull();
    expect(plan(stock(DEAR_AND_CHEAP, { particles: null }))).toMatchObject({
      upgrades: [],
      unused: { count: 50, because: "unknown" },
    });
  });
});

describe("the liquid of a whole day", () => {
  const day = (aDay: number | null, boron: number | null) =>
    dayOfParticleLiquids(
      stock({ "Warriors Rule": 3000 }, { liquids: [0, 0, 0, 0] }),
      DEFAULT_BUBBLE_WISHES,
      { aDay, boron }
    );

  it("is what its upgrades take, whatever is held", () => {
    // 152 each at levels 3000 to 3002
    expect(day(3, 9)).toEqual([456, 0, 0, 0]);
  });

  it("is that of the most upgrades there can be when they are not known", () => {
    // 2 x (2 x 1 + 10) = 24: 20 at 152, then 4 at 153
    expect(day(null, 1)).toEqual([3652, 0, 0, 0]);
  });

  it("is none without Boron, and unknown when Boron is", () => {
    expect(day(null, 0)).toEqual([0, 0, 0, 0]);
    expect(day(null, null)).toBeNull();
  });
});

describe("the stock of a Save", () => {
  const alchemy = (more: Partial<AlchemyData>) =>
    particleStockOf({
      bubbleLevels: [[], [], [], []],
      liquids: [{ amount: 7.5 }, "locked", null, "locked"],
      boron: 9,
      particleUpgradesLeft: 6,
      ...more,
    } as AlchemyData);

  it("has none of a locked liquid, and an unknown one stays unknown", () => {
    expect(alchemy({}).liquids).toEqual([7.5, 0, null, 0]);
  });

  it("has no Particle upgrades without Boron", () => {
    expect(alchemy({}).upgradesLeft).toBe(6);
    expect(alchemy({ boron: 0 }).upgradesLeft).toBe(0);
    expect(alchemy({ boron: null }).upgradesLeft).toBeNull();
  });
});
