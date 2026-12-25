import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { sparePage } from "../../../../shared/construction/cog-drags";
import {
  type KeptBoard,
  keepBoard,
} from "../../../../shared/construction/kept-board";
import { constructionCogs } from "../../../../shared/construction/rules";
import {
  GEM_SHOP,
  sampleConstruction,
} from "../../../../shared/construction/testing/sample";
import type { RawJson } from "../../../../types/raw-json";
import type { BoardLaying } from "../../../../types/scripts";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { boardJob, type BoardRequest } from "./board-job";
import { type BoardDeps, runBoard } from "./board-mode";
import { createCogMemory } from "./cog-memory";
import { cogPoint } from "./cog-places";
import { type CogsOptions, createCogsSim } from "./testing/cogs-sim";
import type { LaidOptions } from "./testing/laid-cogs";

/** The Sample Save with places of its Cogs changed around. */
const savedAs = (
  swaps: readonly (readonly [number, number])[] = []
): RawJson => {
  const names = JSON.parse(sampleSave.data.CogO) as string[];
  const numbers = JSON.parse(sampleSave.data.CogM) as Record<string, unknown>;
  for (const [a, b] of swaps) {
    [names[a], names[b]] = [names[b]!, names[a]!];
    const [na, nb] = [numbers[a], numbers[b]];
    delete numbers[a];
    delete numbers[b];
    if (nb !== undefined) {
      numbers[a] = nb;
    }
    if (na !== undefined) {
      numbers[b] = na;
    }
  }
  return {
    ...sampleSave,
    data: {
      ...sampleSave.data,
      ...GEM_SHOP,
      CogO: JSON.stringify(names),
      CogM: JSON.stringify(numbers),
    },
  } as unknown as RawJson;
};
const construction = (raw: RawJson) =>
  sampleConstruction(raw.data as unknown as Record<string, unknown>);

const saved = construction(savedAs());
const { layout } = constructionCogs(saved);
const LOCKED = [...saved.board, ...saved.sideColumns]
  .filter(({ open }) => open !== true)
  .map(({ slot }) => slot);
const FLAGS = saved.flags.filter((flag) => typeof flag === "number");

/** Two places with the same Cog, whose printed build rate is 0. */
const topazWithoutBuild = (): [number, number] => {
  const { cogs } = constructionCogs(saved);
  const [a, b] = saved.board
    .map(({ place }) => place)
    .filter(
      (place) =>
        cogs[place]?.name === "CogCry0" && cogs[place].own.buildRate === 0
    );
  return [a!, b!];
};

/** A board to lay: these places of the one there change around. */
const target = (...swaps: [number, number][]) => {
  const wanted = [...layout];
  for (const [a, b] of swaps) {
    [wanted[a], wanted[b]] = [wanted[b]!, wanted[a]!];
  }
  return wanted;
};

const sim = ({
  wanted = target([3, 108], [30, 109]),
  later = null,
  prints,
  plan = null,
  ...options
}: Partial<CogsOptions> & {
  wanted?: readonly number[];
  /** The Save that comes when one is waited for. */
  later?: RawJson | null;
  prints?: LaidOptions["prints"];
  /** These drags, in place of the wanted board. */
  plan?: { from: number; to: number }[] | null;
} = {}) => {
  const run = createCogsSim({
    save: savedAs(),
    locked: Object.fromEntries(LOCKED.map((slot) => [slot, 5])),
    flags: FLAGS,
    laid: { save: saved, layout, prints },
    ...options,
  });
  const memory = createCogMemory();
  const published: BoardLaying[] = [];
  const kept: KeptBoard[] = [];
  const asked: BoardRequest[] = [];
  const { deps } = run;
  let raw = options.save ?? savedAs();
  let receivedAt = deps.now();
  const snapshot = () =>
    ({
      save: raw,
      receivedAt,
      lastUpdated: receivedAt,
      fromCache: false,
    }) as never;
  const waits: number[] = [];
  deps.save = {
    latest: snapshot,
    waitForNewer: async (_, { timeoutMs }) => {
      waits.push(timeoutMs);
      await deps.wait(later === null ? timeoutMs : 60_000);
      if (later === null) {
        return null;
      }
      // The game has played on.
      raw = {
        ...later,
        data: { ...later.data, PlayedOn: receivedAt },
      } as unknown as RawJson;
      receivedAt = deps.now();
      return snapshot();
    },
  };
  const board: BoardDeps = {
    ...deps,
    memory,
    publish: (laying) => published.push(laying),
    keepUntouched: (make) => {
      if (kept.length === 0) {
        kept.push(make());
      }
    },
    plan: async (request) => {
      asked.push(request);
      // The board that is wanted, by the Cogs of the first Save.
      const job = boardJob({
        ...request,
        given: givenOf(wanted),
      });
      return plan === null
        ? job
        : {
            ...job,
            drags: plan.map(({ from, to }) => ({
              from,
              to,
              cog: layout[from]!,
              other: layout[to]!,
              shelfOpen: false,
              page: sparePage(from) ?? sparePage(to),
            })),
          };
    },
  };
  return {
    ...run,
    memory,
    published,
    kept,
    asked,
    waits,
    lay: () => runBoard(board, { goal: "auto", given: null }),
    drags: () => run.cogs.did.filter((one) => one.startsWith("drag ")),
  };
};
const givenOf = (wanted: readonly number[]): KeptBoard =>
  keepBoard(saved, wanted);
const failure = (run: Promise<unknown>): Promise<string> =>
  run.then(
    () => "it did not fail",
    (error: Error) => error.message
  );
const said = ({ logs }: { logs: string[] }) => logs.join("\n");

describe("laying a plan", () => {
  test("drags every Cog where it belongs, and leaves all switches off", async () => {
    const run = sim({ at: "world", switches: { trash: true, shelf: true } });
    expect(await run.lay()).toEqual({ drags: 2, lost: 0, end: "laid" });
    expect(run.drags()).toHaveLength(2);
    const { board } = run.laid!;
    expect(board.layout[3]).toBe(108);
    expect(board.layout[30]).toBe(109);
    expect(run.screen.at).toBe("world");
    expect(run.cogs.switches).toEqual({
      shelf: false,
      placeFlags: false,
      trash: false,
    });
    expect(run.cogs.display).toBe(0);
    expect(run.published).toEqual([
      { at: expect.any(Number), drags: 2, off: [] },
    ]);
    expect(said(run)).toContain("the Cog board is laid: build rate");
  });

  test("a second press moves nothing, although the Save is still the old one", async () => {
    const run = sim();
    await run.lay();
    const clicks = run.screen.clicks.length;
    expect(await run.lay()).toEqual({
      drags: 0,
      lost: 0,
      end: "nothing to do",
    });
    expect(run.screen.clicks).toHaveLength(clicks);
    expect(said(run)).toContain(
      "nothing to do: the Cog board is good as it is"
    );
  });

  test("a character from a maker goes through a Spare place, on whatever page", async () => {
    const run = sim({ wanted: target([96, 40]) });
    await run.lay();
    expect(run.laid!.board.layout[40]).toBe(96);
    // Out to the Spare place, onto the board, and the other Cog to the maker.
    expect(run.drags()).toHaveLength(3);
    expect(run.cogs.switches.shelf).toBe(false);
  });

  test("a Small cog into a Side column, from a page further on", async () => {
    const small = saved.sparePlaces.findLast(
      ({ cog }) => cog !== null && cog !== "empty" && cog.kind === "small"
    )!.place;
    const run = sim({ wanted: target([228, small]) });
    await run.lay();
    // Which of the same Small cogs it is does not matter.
    const { cogs } = constructionCogs(saved);
    expect(cogs[run.laid!.board.layout[228]!]!.name).toBe(cogs[small]!.name);
  });

  test("a joined Excogia square, whose pieces look different", async () => {
    const run = sim({
      wanted: target([60, 62], [61, 63], [72, 74], [73, 75]),
    });
    expect((await run.lay()).end).toBe("laid");
    expect(run.laid!.board.layout[62]).toBe(60);
  });

  test("the board before our first drag is kept", async () => {
    const run = sim();
    await run.lay();
    expect(run.kept).toEqual([keepBoard(saved, layout)]);
  });
});

describe("a drag that goes wrong", () => {
  test("a lost one is sent again", async () => {
    const run = sim({ drags: (nth) => (nth === 1 ? "lost" : "lands") });
    expect(await run.lay()).toEqual({ drags: 2, lost: 1, end: "laid" });
    expect(run.laid!.board.layout[3]).toBe(108);
  });

  test.each([
    [4, 5],
    [5, 4],
  ])(
    "the box that a lost one opens is closed before the next look (%p, %p)",
    async (a, b) => {
      const run = sim({
        boxes: true,
        drags: (nth) => (nth === 1 ? "lost" : "lands"),
        plan: [{ from: a, to: b }],
      });
      expect(await run.lay()).toEqual({ drags: 1, lost: 1, end: "laid" });
      expect(run.screen.clicks.filter((one) => one === "neutral")).toHaveLength(
        1
      );
      expect(run.waits).toEqual([]);
    }
  );

  test("the log says what came of each drag", async () => {
    const run = sim({ drags: (nth) => (nth === 1 ? "lost" : "lands") });
    await run.lay();
    const lines = run.logs.filter((line) => line.includes("drag "));
    expect(lines).toEqual([
      expect.stringMatching(/drag 1 of 2, .* to .*: did nothing, sent again$/),
      expect.stringMatching(/drag 1 of 2, .* to .*: landed$/),
      expect.stringMatching(/drag 2 of 2, .* to .*: landed$/),
    ]);
  });

  test("one that never lands: it waits for a newer Save, and plans once more", async () => {
    const run = sim({
      drags: (nth) => (nth <= 3 ? "lost" : "lands"),
      later: savedAs(),
    });
    expect(await run.lay()).toEqual({ drags: 2, lost: 3, end: "laid" });
    expect(said(run)).toContain("did nothing 3 times");
    expect(run.waits).toHaveLength(1);
    expect(run.asked).toHaveLength(2);
  });

  test("without a newer Save the Cogs stay as they are", async () => {
    const run = sim({ drags: () => "lost" });
    expect((await run.lay()).end).toBe("off");
    expect(run.waits).toEqual([5 * 60_000]);
    expect(said(run)).toContain("no newer Save came");
    expect(run.screen.at).toBe("world");
  });

  test("one that ends elsewhere stops the laying", async () => {
    const run = sim({ drags: (nth) => (nth === 1 ? "elsewhere" : "lands") });
    await run.lay();
    expect(run.drags()).toHaveLength(1);
    expect(said(run)).toContain("cannot be told");
    // Only a later Save tells where the Cogs lie.
    expect(run.memory.now(saved, 0)).toBeNull();
  });

  test("two that look alike are dragged once, and taken as landed", async () => {
    // Two Topaz Cogs that print 0 wherever they lie.
    const alike = topazWithoutBuild();
    const run = sim({ wanted: target(alike), drags: () => "lost" });
    await run.lay();
    expect(said(run)).not.toContain("did nothing");
    expect(run.memory.now(saved, 0)!.layout[alike[0]]).toBe(alike[1]);
  });

  test("no drag goes out while trash does not read off", async () => {
    const run = sim({
      drags: (_, cogs) => {
        cogs.switches.trash = true;
        return "lands";
      },
    });
    expect(await failure(run.lay())).toContain("trash does not read off");
    expect(run.drags()).toHaveLength(1);
    expect(run.cogs.did).toEqual([
      "dragged with trash on",
      expect.stringContaining("drag "),
    ]);
  });
});

describe("the totals", () => {
  const wrong: LaidOptions["prints"] = (total, value) =>
    total === "buildRate" ? value * 1.03 : value;

  test("not as the rules give before the first drag: nothing moves, and the page gets both numbers", async () => {
    const run = sim({ prints: wrong });
    expect((await run.lay()).end).toBe("off");
    expect(run.drags()).toEqual([]);
    const [{ off, drags } = { off: [], drags: -1 }] = run.published;
    expect(drags).toBe(0);
    expect(off).toHaveLength(1);
    expect(off[0]!.total).toBe("buildRate");
    expect(off[0]!.screen / off[0]!.rules).toBeCloseTo(1.03, 1);
  });

  test("a Save that shows the Cogs as known: the formula is off", async () => {
    const run = sim({ prints: wrong, later: savedAs() });
    expect((await run.lay()).end).toBe("off");
    expect(said(run)).toContain("the formula is off");
    expect(run.asked).toHaveLength(1);
  });

  test("a Save that shows them elsewhere: it plans again from there", async () => {
    // The player changed two Cogs around since the first Save.
    const moved = target([0, 57]);
    const run = sim({
      laid: { save: saved, layout: moved },
      later: savedAs([[0, 57]]),
    });
    expect((await run.lay()).end).toBe("laid");
    expect(said(run)).toContain("elsewhere");
    expect(run.asked).toHaveLength(2);
  });

  test("off after the last drag: the board stays", async () => {
    const run: ReturnType<typeof sim> = sim({
      prints: (total, value) =>
        run.drags().length === 2 && total === "flaggyRate"
          ? value * 1.05
          : value,
    });
    expect((await run.lay()).end).toBe("off");
    expect(run.drags()).toHaveLength(2);
    expect(said(run)).toContain("the totals after the last drag");
  });

  test("that do not read: nothing moves", async () => {
    const run = sim({ covered: (read) => read === "totals" });
    expect(await failure(run.lay())).toContain("they do not read");
    expect(run.drags()).toEqual([]);
  });

  test("that the Save cannot give: no input at all", async () => {
    const without = {
      ...savedAs(),
      data: { ...savedAs().data, GemItemsPurchased: undefined },
    } as unknown as RawJson;
    const run = sim({ save: without });
    expect(await failure(run.lay())).toContain("the gem shop's part");
    expect(run.drags()).toEqual([]);
  });
});

describe("a stop in the middle", () => {
  test("nothing is put back, and the next Run goes on from there", async () => {
    let isStopped = false;
    const run = sim({
      wanted: target([3, 108], [30, 109], [15, 110]),
      drags: (nth) => {
        isStopped = nth === 2;
        return "lands";
      },
    });
    const { deps } = run;
    const read = deps.game.readSlots;
    deps.game.readSlots = async (...args) => {
      if (isStopped) {
        isStopped = false;
        throw new OperationCancelledError();
      }
      return read(...args);
    };
    await failure(run.lay());
    expect(run.drags()).toHaveLength(2);
    expect(run.memory.pending()).not.toBeNull();
    expect(await run.lay()).toMatchObject({ drags: 1, end: "laid" });
    expect(said(run)).toContain("it landed");
    expect(run.drags()).toHaveLength(3);
    expect(run.waits).toEqual([]);
  });
});

test("after a Game restart it waits for a Save of the restarted game", async () => {
  const run = sim({ later: savedAs() });
  run.memory.forgetGame(run.deps.now());
  await run.lay();
  expect(run.waits).toHaveLength(1);
});

test("without a Save nothing is sent", async () => {
  const run = sim();
  run.memory.forgetGame(run.deps.now());
  expect((await run.lay()).end).toBe("no Save");
  expect(run.screen.clicks).toEqual([]);
});

describe("the daily gift bar", () => {
  test("a board that needs a drag at it is not begun, and it says why", async () => {
    const run = sim({
      at: "world",
      giftBar: true,
      wanted: target([3, 108], [84, 109]),
    });
    expect(
      await run.lay().then(
        () => "it did not fail",
        (error: Error) => error.message
      )
    ).toMatch(/^the daily gift bar .* Claim it/);
    expect(run.cogs.did).toEqual([]);
    expect(run.screen.clicks).not.toContain("gift");
    expect(run.memory.pending()).toBeNull();
  });

  test("one that needs none is laid", async () => {
    const run = sim({ at: "world", giftBar: true });
    await run.lay();
    expect(run.cogs.did).toHaveLength(2);
  });
});

test("while Cogs are moved trash is off, and the Cog shelf is open only for a drag with a maker at one end", async () => {
  const makerAt = ({ x, y }: { x: number; y: number }) =>
    Array.from({ length: 12 }, (_, i) => cogPoint(96 + i)).some(
      (maker) => maker.x === x && maker.y === y
    );
  const seen: { trash: boolean; shelf: boolean; hasMaker: boolean }[] = [];
  const small = saved.sparePlaces.findLast(
    ({ cog }) => cog !== null && cog !== "empty" && cog.kind === "small"
  )!.place;
  const run = sim({
    switches: { trash: true, shelf: true },
    wanted: target([96, 40], [3, 108], [228, small]),
    // Also when it is sent again.
    drags: (nth, { switches }, { from, to }) => {
      seen.push({
        trash: switches.trash,
        shelf: switches.shelf,
        hasMaker: makerAt(from) || makerAt(to),
      });
      return nth % 3 === 1 ? "lost" : "lands";
    },
  });
  expect((await run.lay()).end).toBe("laid");
  expect(seen.some(({ hasMaker }) => hasMaker)).toBe(true);
  expect(seen.some(({ hasMaker }) => !hasMaker)).toBe(true);
  for (const { trash, shelf, hasMaker } of seen) {
    expect(trash).toBe(false);
    // A place of the board under the open shelf would be a maker's.
    expect(shelf).toBe(hasMaker);
  }
});

describe("what the Cogs show", () => {
  /** Stops the Run at the look after a drag. */
  const stopAt = (run: ReturnType<typeof sim>, when: () => boolean) => {
    const { deps } = run;
    const read = deps.game.readSlots;
    let hasStopped = false;
    deps.game.readSlots = async (...args) => {
      if (!hasStopped && when()) {
        hasStopped = true;
        throw new OperationCancelledError();
      }
      return read(...args);
    };
  };

  test("a Run after a stopped one puts back what was there before the first", async () => {
    const run = sim({ display: 2 });
    stopAt(run, () => run.drags().length === 1);
    await failure(run.lay());
    expect(run.cogs.display).toBe(1);
    await run.lay();
    expect(run.cogs.display).toBe(2);
    // Then it is the player's again.
    run.cogs.display = 3;
    expect(run.memory.borrowsDisplay("flaggyRate")).toBe("flaggyRate");
  });

  test("it is put back after a drag that never lands, too", async () => {
    const run = sim({ display: 2, drags: () => "lost" });
    await run.lay();
    expect(run.cogs.display).toBe(2);
  });
});

// The game turned two pages on one click of an arrow (ADR 0084, #627).
describe("a page that turns twice", () => {
  const { cogs: listed } = constructionCogs(saved);
  /** One that prints a build rate, onto page 2, and at the same place of page 3
   *  its double: the same picture and the same numbers. */
  const one = saved.sparePlaces.find(
    ({ place, cog }) =>
      cog !== null &&
      cog !== "empty" &&
      listed[place]?.kind !== "player" &&
      listed[place]!.own.buildRate > 0
  )!.place;
  const from = 123;
  const double = from + 15;
  const base = savedAs();
  const names = JSON.parse(String(base.data.CogO)) as string[];
  const numbers = JSON.parse(String(base.data.CogM)) as Record<string, unknown>;
  names[from] = names[one]!;
  names[double] = names[from]!;
  numbers[from] = numbers[one];
  numbers[double] = numbers[from];
  const raw = {
    ...base,
    data: {
      ...base.data,
      CogO: JSON.stringify(names),
      CogM: JSON.stringify(numbers),
    },
  } as unknown as RawJson;
  const doubled = construction(raw);
  const start = constructionCogs(doubled).layout;
  const twice = (options: Parameters<typeof sim>[0]) =>
    sim({
      save: raw,
      laid: { save: doubled, layout: start },
      plan: [{ from, to: 3 }],
      page: 1,
      frameMs: 60,
      ...options,
    });

  test.each([
    ["at once", [0, 0]],
    ["late", [40, 100]],
    ["late, in a stall", [40, 1000]],
  ])("%s: the drag goes out on the named page", async (_, turns) => {
    const run = twice({ turns: (nth) => (nth === 1 ? turns : [0]) });
    expect((await run.lay()).end).toBe("laid");
    expect(run.drags()).toEqual([`drag ${from} to 3`]);
  });

  test("before a drag that is sent again, too", async () => {
    const pages: number[] = [];
    const run = twice({
      drags: (nth, cogs) => {
        pages.push(cogs.page);
        if (nth === 1) {
          cogs.page = 3;
          return "lost";
        }
        return "lands";
      },
    });
    expect((await run.lay()).end).toBe("laid");
    expect(pages).toEqual([2, 2]);
    expect(said(run)).toContain(
      "page 3 of the Spare places shows, not 2: turn back"
    );
    expect(run.drags()).toEqual([`drag ${from} to 3`]);
  });

  test("a drag whose box lies over the page number is sent again", async () => {
    // Its end is on the page, beside the number.
    const run = twice({
      boxes: true,
      plan: [{ from: 3, to: 132 }],
      drags: (nth) => (nth === 1 ? "lost" : "lands"),
    });
    expect((await run.lay()).end).toBe("laid");
    expect(run.drags()).toEqual(["drag 3 to 132"]);
  });

  test("when the last drag of a stopped Run is looked at", async () => {
    let isStopped = false;
    const run = twice({
      drags: (nth) => {
        isStopped = nth === 1;
        return "lands";
      },
      // Turned to anew in the next Run.
      turns: (nth) => (nth === 2 ? [40, 100] : [0]),
    });
    const read = run.deps.game.readSlots;
    run.deps.game.readSlots = async (...args) => {
      if (isStopped) {
        isStopped = false;
        throw new OperationCancelledError();
      }
      return read(...args);
    };
    await failure(run.lay());
    run.cogs.page = 1;
    await failure(run.lay());
    expect(said(run)).toContain("it landed");
  });
});

test("started with trash on, it is switched off before all else", async () => {
  const run = sim({ switches: { trash: true } });
  await run.lay();
  expect(run.screen.clicks.slice(0, 2)).toEqual(["lava", "switch trash"]);
});
