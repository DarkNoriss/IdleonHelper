import { describe, expect, it } from "bun:test";
import type { PaidLevel, PayToWin } from "@/types/alchemy";
import { type PayToWinInput, payToWinPrice, planPayToWin } from "./pay-to-win";

const paid = (level: PaidLevel["level"], highest: number | null) => ({
  level,
  highest,
});

/** All at the highest level, for an account whose best Alchemy level is 100. */
const full = (): PayToWin => ({
  cauldrons: Array.from({ length: 4 }, () => ({
    speed: paid(150, 150),
    newBubble: paid(125, 125),
    boostReq: paid(100, 100),
  })),
  liquids: Array.from({ length: 4 }, () => ({
    regen: paid(100, 100),
    capacity: paid(80, 80),
  })),
  vials: { attempts: paid(15, 15), rng: paid(45, 45) },
  player: { speed: paid(100, 100), exp: paid(100, 100) },
});

const plan = (
  change: (levels: PayToWin) => void,
  more: Partial<PayToWinInput> = {}
) => {
  const levels = full();
  change(levels);
  return planPayToWin({
    levels,
    liquidsOpen: [true, true, true, true],
    bestLevel: 200,
    coins: 1e6,
    coinsAtFirstLook: 1e6,
    spentToday: 0,
    coinShare: 10,
    ...more,
  });
};
const names = (...input: Parameters<typeof plan>) =>
  plan(...input).buys.map(({ upgrade }) => `${upgrade.group} ${upgrade.kind}`);

describe("the prices", () => {
  it("are those of the write-up of #634", () => {
    const first = payToWinPrice({ group: "vials", kind: "attempts" }, 0);
    expect(first).toBe(10_000);
    // The last level of each, in millions
    expect(
      [
        payToWinPrice({ group: "cauldron", cauldron: 0, kind: "speed" }, 149),
        payToWinPrice(
          { group: "cauldron", cauldron: 0, kind: "newBubble" },
          124
        ),
        payToWinPrice({ group: "cauldron", cauldron: 0, kind: "boostReq" }, 99),
        payToWinPrice({ group: "liquid", liquid: 0, kind: "regen" }, 99),
        payToWinPrice({ group: "liquid", liquid: 0, kind: "capacity" }, 79),
        payToWinPrice({ group: "vials", kind: "attempts" }, 14),
        payToWinPrice({ group: "vials", kind: "rng" }, 44),
      ].map((coins) => Math.round(coins / 1e6))
    ).toEqual([238, 421, 695, 240, 131, 164, 92]);
    expect(payToWinPrice({ group: "player", kind: "exp" }, 299)).toBeCloseTo(
      1.2e14,
      -13
    );
  });
});

describe("what is bought", () => {
  it("is the cheapest next level first, whatever it is", () => {
    // 10,000 for the attempts, and 2,500 then 2,867 for the speed
    const { buys, state } = plan(
      (levels) => {
        levels.vials.attempts.level = 0;
        levels.cauldrons[2]!.speed.level = 0;
      },
      { coinsAtFirstLook: 54_000 }
    );
    expect(state).toBe("todo");
    expect(buys).toEqual([
      {
        upgrade: { group: "cauldron", cauldron: 2, kind: "speed" },
        from: 0,
        to: 2,
        coins: 5372,
      },
    ]);
  });

  it("is the player's only once the rest is at its highest", () => {
    const player = (levels: PayToWin) => {
      levels.player.speed = paid(0, 100);
    };
    expect(names(player)).toEqual(["player speed"]);
    // 164M for the last attempt, which waits for coins: the player's does too.
    expect(
      plan((levels) => {
        player(levels);
        levels.vials.attempts.level = 14;
      })
    ).toMatchObject({
      state: "nothingToDo",
      because: "overDailyShare",
      nextPrice: 163_840_000,
    });
  });

  it("takes at most the share of the day, given what is spent already", () => {
    const attempts = (levels: PayToWin) => {
      levels.vials.attempts.level = 0;
    };
    const levels = (more: Partial<PayToWinInput>) =>
      plan(attempts, more).buys[0]?.to ?? 0;
    expect(levels({ coinsAtFirstLook: 100_000 })).toBe(1);
    expect(levels({ coinsAtFirstLook: 100_000, spentToday: 1 })).toBe(0);
    expect(levels({ coinsAtFirstLook: 300_000 })).toBe(2);
    expect(levels({ coinsAtFirstLook: 300_000, coins: 29_999 })).toBe(1);
  });

  it("waits with a liquid's own until it is open", () => {
    const third = (levels: PayToWin) => {
      levels.liquids[2]!.capacity.level = "locked";
    };
    expect(
      plan(third, { liquidsOpen: [true, true, false, false] })
    ).toMatchObject({ state: "done", buys: [] });
    // Open and still at -1: the fourth tab makes it 0.
    expect(names(third)).toEqual(["liquid capacity"]);
    expect(plan(third, { liquidsOpen: [true, true, null, true] }).state).toBe(
      "unknown"
    );
  });

  it("leaves Regen of the fourth liquid until Alchemy level 120", () => {
    const fourth = (levels: PayToWin) => {
      levels.liquids[3]!.regen.level = 0;
    };
    expect(names(fourth, { bestLevel: 119 })).toEqual([]);
    expect(names(fourth, { bestLevel: 120 })).toEqual(["liquid regen"]);
  });

  it("says when it is done or not known", () => {
    expect(plan(() => {})).toMatchObject({
      state: "done",
      because: "allHighest",
      nextPrice: null,
    });
    const first = (levels: PayToWin) => {
      levels.vials.rng.level = 0;
    };
    expect(plan(first, { coinsAtFirstLook: null }).because).toBe("coinsUnread");
    expect(
      plan((levels) => {
        levels.vials.rng.level = null;
      })
    ).toMatchObject({ state: "unknown", because: "levelsUnread", buys: [] });
  });
});
