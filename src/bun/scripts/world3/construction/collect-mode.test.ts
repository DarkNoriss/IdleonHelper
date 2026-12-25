import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { sampleConstruction } from "../../../../shared/construction/testing/sample";
import type { RawJson } from "../../../../types/raw-json";
import type { JewelCogsSeen } from "../../../../types/scripts";
import { createCogMemory } from "./cog-memory";
import { collect, noneCollected, runCollect } from "./collect-mode";
import { type CogsOptions, createCogsSim } from "./testing/cogs-sim";

const EVERY_PLACE = Array.from({ length: 120 }, (_, spare) => spare);

/** A Save of an account that may take 5 Jewel Cogs a day and has all 120 Spare
 *  places. The Sample Save leaves `OptLacc` out. */
const savedWith = (
  taken: unknown = 0,
  data: Record<string, unknown> = {}
): RawJson =>
  ({
    ...sampleSave,
    data: {
      ...sampleSave.data,
      OptLacc: Array.from({ length: 701 }, (_, i) =>
        i === 414 ? taken : i === 311 ? "n" : 0
      ),
      ...data,
    },
  }) as unknown as RawJson;

const KEPT_FREE = 8;

const sim = ({
  taken = 0,
  ...options
}: Partial<CogsOptions> & { taken?: unknown } = {}) => {
  const published: (JewelCogsSeen | null)[] = [];
  const memory = createCogMemory((seen) => published.push(seen));
  const run = createCogsSim({
    save: savedWith(taken),
    free: EVERY_PLACE.slice(100, 112),
    waiting: [55, 34, 26, 18],
    jewelCogsLeft: 0,
    refill: 11,
    ...options,
  });
  return {
    ...run,
    memory,
    published,
    collect: () => runCollect({ ...run.deps, memory }),
  };
};
const failure = (run: Promise<void>): Promise<string> =>
  run.then(
    () => "it did not fail",
    (error: Error) => error.message
  );
const said = ({ logs }: ReturnType<typeof sim>) => logs.join("\n");

test("the Save these tests start from", () => {
  const { daily, sparePlacesUsable } = sampleConstruction(savedWith().data);
  expect(daily).toMatchObject({
    jewelCogsTaken: 0,
    jewelCogsADay: 5,
    smallCogsADay: 2,
  });
  expect(sparePlacesUsable.atLeast).toBe(120);
});

describe("what it takes", () => {
  test("the same while the daily gift bar shows, which is not clicked", async () => {
    const free = sim({ at: "world", jewelCogsLeft: 2, taken: 3 });
    await free.collect();
    const run = sim({
      at: "world",
      jewelCogsLeft: 2,
      taken: 3,
      giftBar: true,
    });
    await run.collect();
    expect(run.cogs.did.length).toBeGreaterThan(0);
    expect(run.cogs.did).toEqual(free.cogs.did);
    expect(run.screen.clicks).not.toContain("gift");
  });

  test("the Jewel Cogs first, then Ulti Cogs, to the places kept free", async () => {
    const run = sim({
      at: "world",
      jewelCogsLeft: 2,
      taken: 3,
      free: EVERY_PLACE.slice(100, 100 + KEPT_FREE + 4),
    });
    await run.collect();
    expect(run.cogs.did).toEqual([
      "jewel to 100",
      "jewel to 101",
      "cog of 3 to 102",
      "cog of 3 to 103",
    ]);
    expect(said(run)).toContain("collected 2 Jewel Cogs, 2 Ulti Cogs");
    expect(said(run)).toContain("stopped at the 8 Spare places");
    expect(run.screen.at).toBe("world");
  });

  test("then from the best maker down", async () => {
    const run = sim({ waiting: [9, 1, 0, 2] });
    await run.collect();
    expect(run.cogs.did.map((one) => one.split(" to ")[0])).toEqual([
      "cog of 3",
      "cog of 3",
      "cog of 1",
      "cog of 0",
    ]);
  });

  test("an Ulti maker that fills slowly: the others are taken then", async () => {
    const run = sim({ jewelCogsLeft: 5, refill: 0, waiting: [9, 0, 0, 6] });
    await run.collect();
    expect(run.cogs.did.map((one) => one.split(" to ")[0])).toEqual([
      "jewel",
      "cog of 0",
      "cog of 0",
      "cog of 0",
    ]);
    expect(run.published.at(-1)).toMatchObject({ left: 4 });
  });

  test("a Cog goes to a free place in between, on whatever page", async () => {
    const run = sim({
      page: 6,
      free: [3, 40, ...EVERY_PLACE.slice(110, 118)],
    });
    await run.collect();
    expect(run.cogs.did).toEqual(["cog of 3 to 3", "cog of 3 to 40"]);
  });

  test("a Spare place that the Save does not prove is left alone", async () => {
    const run = sim({
      save: savedWith(0, {
        CogO: JSON.stringify(
          Array.from({ length: 252 }, (_, place) =>
            place >= 108 && place < 120 ? "Cog0A00" : "Blank"
          )
        ),
        GemItemsPurchased: "[]",
        CogM: "{}",
      }),
      places: 120,
      free: EVERY_PLACE.slice(12),
    });
    const { sparePlacesUsable } = sampleConstruction(
      run.deps.save.latest()!.save.data as Record<string, unknown>
    );
    await run.collect();
    expect(run.cogs.did.length).toBeLessThanOrEqual(
      Math.max(0, sparePlacesUsable.atLeast - 12 - KEPT_FREE)
    );
  });
});

describe("Jewel Cogs alone", () => {
  const collectJewels = async (
    options: Parameters<typeof sim>[0]
  ): Promise<ReturnType<typeof sim>> => {
    const run = sim(options);
    const saved = sampleConstruction(
      run.deps.save.latest()!.save.data as Record<string, unknown>
    );
    await collect(
      { ...run.deps, memory: run.memory },
      saved,
      KEPT_FREE,
      noneCollected(),
      true
    );
    return run;
  };

  test("all of them, and no other Cog though there is room", async () => {
    const run = await collectJewels({ jewelCogsLeft: 2, taken: 3 });
    expect(run.cogs.did).toEqual(["jewel to 100", "jewel to 101"]);
    expect(said(run)).toContain("no Jewel Cog is left today");
  });

  test("none with too few Ulti Cogs waiting: it would be one of those", async () => {
    const run = await collectJewels({
      jewelCogsLeft: 2,
      taken: 3,
      waiting: [55, 34, 26, 5],
    });
    expect(run.cogs.did).toEqual([]);
    expect(said(run)).toContain("no more Jewel Cog can be taken now");
  });

  test("none when it is not known whether one is left", async () => {
    const run = await collectJewels({ jewelCogsLeft: 2, taken: "x" });
    expect(run.cogs.did).toEqual([]);
  });
});

describe("it ends with the reason", () => {
  test("no room", async () => {
    const run = sim({ free: EVERY_PLACE.slice(100, 100 + KEPT_FREE) });
    await run.collect();
    expect(run.cogs.did).toEqual([]);
    expect(said(run)).toContain("no room: 8 Spare places free, and 8 stay");
  });

  test("nothing waits", async () => {
    const run = sim({ waiting: [0, 0, 0, 0] });
    await run.collect();
    expect(run.cogs.did).toEqual([]);
    expect(said(run)).toContain("nothing to do: no Cog waits at any maker");
    expect(run.published).toEqual([]);
  });

  test("how many places to keep free is unknown: no input", async () => {
    const run = sim({ save: savedWith(0, { Research: "" }) });
    await run.collect();
    expect(run.screen.clicks).toEqual([]);
    expect(said(run)).toContain("does not say how many Small cogs");
  });
});

describe("the Jewel Cogs left", () => {
  test("are published after each one", async () => {
    const run = sim({ jewelCogsLeft: 2, taken: 3 });
    await run.collect();
    expect(run.published.map((seen) => seen?.left).slice(0, 2)).toEqual([1, 0]);
    expect(run.published.at(-1)?.left).toBe(0);
  });

  test("are none when an Ulti Cog came although enough waited", async () => {
    // The player took all five since the Save.
    const run = sim({ jewelCogsLeft: 0, taken: 0 });
    await run.collect();
    expect(run.published[0]?.left).toBe(0);
  });

  test("are not known when the Save does not say: none is published", async () => {
    const run = sim({ jewelCogsLeft: 5, taken: "x" });
    await run.collect();
    expect(run.cogs.did[0]).toContain("jewel");
    expect(run.published[0]).toBeNull();
  });

  test("count by what was seen, not by an older Save", async () => {
    const run = sim({ jewelCogsLeft: 5, taken: 0 });
    run.memory.sawJewelCogs({ left: 5, seenAt: run.deps.now() });
    await run.collect();
    expect(run.memory.jewelCogsLeft({ left: 5, at: run.deps.now() })).toBe(1);
  });

  test("are not known any more after a Game restart", () => {
    const { memory, published } = sim();
    memory.sawJewelCogs({ left: 2, seenAt: 1 });
    memory.forgetGame();
    expect(published.at(-1)).toBeNull();
    expect(memory.jewelCogsLeft({ left: 5, at: 0 })).toBe(5);
  });
});

describe("what it does not see", () => {
  test("a lost click goes out again, and counts once", async () => {
    const run = sim({
      free: EVERY_PLACE.slice(0, KEPT_FREE + 2),
      loses: (click, nth) => click === "collect 3" && nth === 1,
    });
    await run.collect();
    expect(run.cogs.did).toHaveLength(2);
    expect(said(run)).toContain("collected 2 Ulti Cogs");
  });

  test("a click that never takes: it stops, counts none and publishes nothing", async () => {
    const run = sim({
      jewelCogsLeft: 5,
      loses: (click) => /collect/.test(click),
    });
    expect(await failure(run.collect())).toContain(
      "collect from the Ulti maker: nothing changed after 3 clicks"
    );
    expect(said(run)).not.toContain("collected");
    expect(run.published).toEqual([null]);
    expect(run.screen.at).toBe("world");
  });

  test("a Cog of a picture that is not known is collected all the same", async () => {
    const run = sim({
      looks: "other",
      jewelCogsLeft: 1,
      taken: 4,
      waiting: [2, 0, 0, 7],
      refill: 5,
      free: EVERY_PLACE.slice(100, 100 + KEPT_FREE + 7),
    });
    await run.collect();
    expect(run.cogs.did.map((one) => one.split(" to ")[0])).toEqual([
      "jewel",
      ...Array.from({ length: 5 }, () => "cog of 3"),
      "cog of 0",
    ]);
    // Which of the two the first one is cannot be told.
    expect(run.published).toEqual([null]);
    expect(said(run)).toContain(
      "collected 1 Nooby Cog, 5 Ulti Cogs, 1 Cog of a kind not known"
    );
    expect(run.screen.at).toBe("world");
  });

  test("a place it cannot read after the click: unknown, not counted", async () => {
    const taken: string[] = [];
    const run = sim({
      jewelCogsLeft: 5,
      // Something lies over the page.
      covered: (read) => read.startsWith("spare") && taken.length > 0,
      onClick: (click) => {
        if (click.startsWith("collect")) {
          taken.push(click);
        }
      },
    });
    expect(await failure(run.collect())).toContain("cannot be told");
    expect(said(run)).not.toContain("collected");
    expect(run.published).toEqual([null]);
    const { save, layout } = run.memory.now(sampleConstruction(), 0)!;
    expect(layout[208]).toBe(208);
    expect(save.sparePlaces[100]!.cog).toBeNull();
  });

  test("a maker whose count does not read: nothing is clicked there", async () => {
    const run = sim({ covered: (read) => read === "waiting 3" });
    expect(await failure(run.collect())).toContain("Ulti maker");
    expect(run.cogs.did).toEqual([]);
  });

  test("the page of the Spare places", async () => {
    const run = sim({ covered: (read) => read === "page" });
    expect(await failure(run.collect())).toContain("page 1");
    expect(run.cogs.did).toEqual([]);
  });
});

// The game turned two pages on one click of an arrow (ADR 0084, #627).
describe("a page that turns twice", () => {
  test.each([
    ["at once", [0, 0]],
    ["late", [40, 100]],
    ["late, in a stall", [40, 1000]],
  ])("%s: it collects only with the named page in view", async (_, turns) => {
    // Page 1 to look, 2 to 8, and back to 2.
    for (let bad = 1; bad <= 13; bad++) {
      const seen: string[] = [];
      const run = sim({
        page: 2,
        frameMs: 60,
        free: [20, 110, ...EVERY_PLACE.slice(112, 119)],
        turns: (nth) => (nth === bad ? turns : [0]),
        onClick: (click, { page }) => {
          if (click.startsWith("collect")) {
            seen.push(`${click} on ${page}`);
          }
        },
      });
      await run.collect();
      expect([bad, seen]).toEqual([bad, ["collect 3 on 2"]]);
      expect(run.cogs.did).toEqual(["cog of 3 to 20"]);
    }
  });

  test("before a click that is sent again, too", async () => {
    const pages: number[] = [];
    const run = sim({
      frameMs: 60,
      free: EVERY_PLACE.slice(20, 20 + KEPT_FREE + 1),
      loses: (click, nth) => click === "collect 3" && nth === 1,
      onClick: (click, state) => {
        if (click.startsWith("collect")) {
          pages.push(state.page);
          state.page = pages.length === 1 ? 3 : state.page;
        }
      },
    });
    await run.collect();
    expect(pages).toEqual([2, 2]);
    expect(said(run)).toContain(
      "page 3 of the Spare places shows, not 2: turn back"
    );
    expect(run.cogs.did).toHaveLength(1);
  });
});

test("started with trash on, it is switched off before all else", async () => {
  const run = sim({ switches: { trash: true } });
  await run.collect();
  expect(run.screen.clicks.slice(0, 2)).toEqual(["lava", "switch trash"]);
});
