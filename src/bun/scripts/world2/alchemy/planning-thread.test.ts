// The Alchemy Script's planning off the Bun main thread (ADR 0014), checked
// without a clock (ADR 0043): a spy counts what the main thread plans.

import { afterAll, describe, expect, spyOn, test } from "bun:test";
import { parseAlchemy } from "../../../../parsers/alchemy";
import * as buys from "../../../../shared/alchemy/bubble-buys";
import * as cauldrons from "../../../../shared/alchemy/cauldron-jobs";
import * as liquids from "../../../../shared/alchemy/liquid-jobs";
import * as rules from "../../../../shared/alchemy/particle-upgrades";
import * as payToWin from "../../../../shared/alchemy/pay-to-win";
import * as posts from "../../../../shared/alchemy/posts";
import * as prisma from "../../../../shared/alchemy/prisma-order";
import {
  ALCHEMY_DEFAULTS,
  wishesOf,
} from "../../../../shared/alchemy/settings";
import * as vials from "../../../../shared/alchemy/vial-jobs";
import { VIALS } from "../../../../shared/alchemy/vials";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import {
  answerAlchemy,
  type BubblesRequest,
  type LiquidsRequest,
  type LookRequest,
  type ParticlesRequest,
  type PostsRequest,
} from "./planning-job";
import { createAlchemyPlanning } from "./planning-thread";
import { alchemySave } from "./testing/alchemy-save";

const request: ParticlesRequest = {
  ask: "particles",
  stock: rules.particleStockOf(
    parseAlchemy(
      alchemySave({ levels: { 0: 300, 6: 300, 37: 300 }, left: 5, builtAt: 1 })
    )!
  ),
  wishes: wishesOf({
    ...ALCHEMY_DEFAULTS,
    goals: [{ flatIndex: 6, level: 400 }],
  }),
};
const here = answerAlchemy(request);

const bubbles: BubblesRequest = {
  ask: "bubbles",
  alchemy: parseAlchemy(
    alchemySave({
      levels: { 35: 400, 36: 40, 71: 30 },
      storage: { Grasslands1: 5e6, Jungle1: 5e6 },
      boron: 0,
      builtAt: 1,
    })
  )!,
  wishes: wishesOf({
    ...ALCHEMY_DEFAULTS,
    goals: [{ flatIndex: 36, level: 41 }],
  }),
  particleUpgradesADay: 0,
  leftOut: new Set([71]),
};

const workers: PostsRequest = {
  ask: "posts",
  alchemy: parseAlchemy(
    alchemySave({
      levels: { 0: 1 },
      posts: Array.from({ length: 6 }, () => "none" as const),
      boron: 0,
      builtAt: 1,
    })
  )!,
  wishes: wishesOf(ALCHEMY_DEFAULTS),
  particleUpgradesADay: 0,
  sigilsCharge: true,
};

const pours: LiquidsRequest = {
  ask: "liquids",
  alchemy: parseAlchemy(
    alchemySave({
      levels: { 0: 1 },
      liquids: [50, 0, 0, 0],
      liquidLevels: [
        { cap: { level: 0, progress: 9 }, rate: { level: 0, progress: 0 } },
      ],
      equinox: 0,
      boron: 0,
      builtAt: 1,
    })
  )!,
  wishes: wishesOf({ ...ALCHEMY_DEFAULTS, poursOverflow: true }),
  particleUpgradesADay: 0,
  caps: [40, null, null, null],
};

const lines: string[] = [];
const planning = createAlchemyPlanning({
  workerPath: new URL(
    "../../../workers/alchemy-planning.worker.ts",
    import.meta.url
  ),
  log: (_, msg) => lines.push(msg),
});
afterAll(() => planning.dispose());

describe("the Alchemy planning off the Bun main thread", () => {
  test("what there is to do too, for Alchemy Auto", async () => {
    const spy = spyOn(rules, "planParticleUpgrades");
    const look: LookRequest = {
      ask: "look",
      alchemy: workers.alchemy,
      wishes: workers.wishes,
      prismaOrder: ALCHEMY_DEFAULTS.prismaOrder,
      particleUpgradesADay: 0,
      sigilsCharge: true,
      areSigilsRaised: false,
      leftOut: new Set([71]),
      coins: "not read",
      builtAt: 1,
      now: 1,
    };
    const answer = await planning.answer(look, createCancellationToken());
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(answer).toEqual(answerAlchemy(look));
    expect(answer.parts.characters.state).toBe("todo");
    expect(lines).toEqual([]);
  });

  test("answers as planning in place, and the thread plans nothing", async () => {
    const spy = spyOn(rules, "planParticleUpgrades");
    const answer = await planning.answer(request, createCancellationToken());
    expect(answer).toEqual(here);
    expect(answer?.upgrades).toHaveLength(5);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(lines).toEqual([]);
  });

  test("the normal upgrades too, without the Bubbles left out", async () => {
    const spy = spyOn(buys, "planMaterialUpgrades");
    const answer = await planning.answer(bubbles, createCancellationToken());
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(answer).toEqual(answerAlchemy(bubbles));
    expect(answer.upgrades[0]).toMatchObject({ level: 40, tags: 8 });
    expect(answer.upgrades.map(({ bubble }) => bubble.flatIndex)).not.toContain(
      71
    );
    expect(lines).toEqual([]);
  });

  test("who moves too, by what the game showed of lab bonus 12", async () => {
    const spy = spyOn(posts, "planPosts");
    const token = createCancellationToken();
    const answer = await planning.answer(workers, token);
    const off = await planning.answer(
      { ...workers, sigilsCharge: false },
      token
    );
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(answer).toEqual(answerAlchemy(workers));
    const toSigils = ({ moves }: typeof answer) =>
      moves.filter(({ to }) => to !== "none" && to.at === "sigil").length;
    expect(toSigils(answer)).toBe(2);
    expect(toSigils(off)).toBe(0);
    expect(lines).toEqual([]);
  });

  test("what goes into Cap and Rate too, by the caps the game showed", async () => {
    const spy = spyOn(liquids, "planStoredLevels");
    const answer = await planning.answer(pours, createCancellationToken());
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(answer).toEqual(answerAlchemy(pours));
    expect(answer.stored.clicks).toMatchObject([{ liquid: 0, upgrade: "cap" }]);
    expect(answer.overflow.spends).toMatchObject([{ liquid: 0 }]);
    expect(lines).toEqual([]);
  });

  test("the Prisma bubbles too, only those that were named", async () => {
    const spy = spyOn(prisma, "planNamedPrisma");
    const ask = {
      ask: "prisma",
      alchemy: parseAlchemy(
        alchemySave({ levels: { 1: 5, 2: 5 }, fragments: 25, builtAt: 1 })
      )!,
      order: [1, 2],
      named: [2],
    } as const;
    const answer = await planning.answer(ask, createCancellationToken());
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(answer).toEqual(answerAlchemy(ask));
    expect(answer.named?.make).toMatchObject([{ flatIndex: 2 }]);
    expect(lines).toEqual([]);
  });

  test("the Vial levels too, without the Vials left out", async () => {
    const spy = spyOn(vials, "planVialLevels");
    const ask = {
      ask: "vials",
      alchemy: parseAlchemy(
        alchemySave({
          levels: { 0: 1 },
          vials: { 0: 1 },
          storage: { [VIALS[0]!.item]: 100 },
          liquids: [50, 0, 0, 0],
          boron: 0,
          builtAt: 1,
        })
      )!,
      wishes: wishesOf(ALCHEMY_DEFAULTS),
      particleUpgradesADay: 0,
      leftOut: new Set<number>(),
    } as const;
    const answer = await planning.answer(ask, createCancellationToken());
    const without = await planning.answer(
      { ...ask, leftOut: new Set([0]) },
      createCancellationToken()
    );
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(answer).toEqual(answerAlchemy(ask));
    expect(answer.levels).toMatchObject([{ level: 1, material: 100 }]);
    expect(without.levels).toEqual([]);
    expect(lines).toEqual([]);
  });

  test("what the bars of the cauldrons go into too", async () => {
    const spy = spyOn(cauldrons, "planCauldrons");
    const { cauldrons: saved, payToWin } = bubbles.alchemy;
    const ask = { ask: "cauldrons", cauldrons: saved, payToWin } as const;
    const answer = await planning.answer(ask, createCancellationToken());
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(answer).toEqual(answerAlchemy(ask));
    expect(answer).toHaveLength(4);
    expect(lines).toEqual([]);
  });

  test("the Pay 2 Win levels too, without the ones left out", async () => {
    const spy = spyOn(payToWin, "planPayToWin");
    const ask = {
      ask: "coins",
      alchemy: parseAlchemy(
        alchemySave({
          levels: { 0: 1 },
          paid: [
            Array.from({ length: 12 }, (_, i) => (i === 0 ? 0 : 200)),
            Array.from({ length: 8 }, () => 200),
            [20, 50],
            [0, 0],
          ],
          coins: 1e5,
          builtAt: 1,
        })
      )!,
      wishes: wishesOf(ALCHEMY_DEFAULTS),
      coinsAtFirstLook: 1e5,
      coinsSpentToday: 7000,
      leftOut: [],
    } as const;
    const answer = await planning.answer(ask, createCancellationToken());
    const upgrade = { group: "cauldron", cauldron: 0, kind: "speed" } as const;
    const without = await planning.answer(
      { ...ask, leftOut: [upgrade] },
      createCancellationToken()
    );
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(answer).toEqual(answerAlchemy(ask));
    expect(answer.buys).toEqual([{ upgrade, from: 0, to: 1, coins: 2500 }]);
    expect(without.buys).toEqual([]);
    expect(lines).toEqual([]);
  });

  test("a stop ends the wait, and the next plan is answered", async () => {
    const token = createCancellationToken();
    const answer = planning.answer(request, token);
    token.cancel();
    await expect(answer).rejects.toBeInstanceOf(OperationCancelledError);
    expect(await planning.answer(request, createCancellationToken())).toEqual(
      here
    );
  });

  test("nothing plans on the thread when the worker does not start", async () => {
    const spy = spyOn(rules, "planParticleUpgrades");
    const broken = createAlchemyPlanning({
      workerPath: new URL("./no-such.worker.ts", import.meta.url),
      log: () => {},
    });
    await expect(
      broken.answer(request, createCancellationToken())
    ).rejects.toThrow();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    broken.dispose();
  });
});
