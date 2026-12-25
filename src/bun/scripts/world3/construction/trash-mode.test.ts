import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { placeText } from "../../../../shared/construction/place-words";
import { planCogs } from "../../../../shared/construction/plan";
import { constructionCogs, EMPTY } from "../../../../shared/construction/rules";
import {
  GEM_SHOP,
  sampleConstruction,
} from "../../../../shared/construction/testing/sample";
import {
  type ListedCog,
  listedCog,
} from "../../../../shared/construction/trash-list";
import type { RawJson } from "../../../../types/raw-json";
import type { ExitCleanup } from "../../define-script";
import { type BoardJob, boardJob } from "./board-job";
import { createCogMemory } from "./cog-memory";
import { cogPoint } from "./cog-places";
import { TRASH } from "./construction-screen";
import { type CogsOptions, createCogsSim } from "./testing/cogs-sim";
import { runTrash } from "./trash-mode";

const raw = (changes: Record<string, unknown> = {}): RawJson =>
  ({
    ...sampleSave,
    data: { ...sampleSave.data, ...GEM_SHOP, ...changes },
  }) as unknown as RawJson;

const saved = sampleConstruction({ ...sampleSave.data, ...GEM_SHOP });
const account = constructionCogs(saved);
const STEPS = 400;
const job = boardJob({
  known: { save: saved, layout: account.layout },
  goal: "auto",
  given: null,
  steps: STEPS,
});
const listed = (places: readonly number[]): ListedCog[] =>
  places.map((place) => listedCog(place, account.cogs[place]!));
/** On page 1 and, if there are any, further on. */
const LIST = [job.trashable[0]!, job.trashable[1]!, job.trashable.at(-1)!];
/** The proof ends on the last page, so the trashing starts there. */
const GONE = [LIST[2]!, LIST[0]!, LIST[1]!];

const sim = ({
  list = listed(LIST),
  later = null,
  layout = account.layout,
  letterSpacing,
  raw: first = raw(),
  plan = null,
  ...options
}: Partial<CogsOptions> & {
  list?: ListedCog[];
  later?: RawJson | null;
  layout?: readonly number[];
  letterSpacing?: -1;
  /** The Save at the start. */
  raw?: RawJson;
  /** Made once for many Runs. */
  plan?: BoardJob | null;
} = {}) => {
  const run = createCogsSim({
    save: first,
    laid: { save: saved, layout, letterSpacing },
    ...options,
  });
  const { deps } = run;
  const memory = createCogMemory();
  const cleanups = new Set<ExitCleanup>();
  let now = first;
  let receivedAt = deps.now();
  const snapshot = () =>
    ({
      save: now,
      receivedAt,
      lastUpdated: receivedAt,
      fromCache: false,
    }) as never;
  let waits = 0;
  deps.save = {
    latest: snapshot,
    waitForNewer: async (_, { timeoutMs }) => {
      waits++;
      await deps.wait(later === null ? timeoutMs : 60_000);
      if (later === null) {
        return null;
      }
      now = later;
      receivedAt = deps.now();
      return snapshot();
    },
  };
  return {
    ...run,
    memory,
    cleanups,
    waits: () => waits,
    trash: () =>
      runTrash(
        {
          ...deps,
          memory,
          onExit: (cleanup) => {
            cleanups.add(cleanup);
            return () => cleanups.delete(cleanup);
          },
          rest: deps.wait,
          plan: async (request) =>
            plan ?? boardJob({ ...request, steps: STEPS }),
        },
        { goal: "auto", list }
      ),
    gone: () =>
      run.cogs.did.flatMap((one) =>
        one.startsWith("trash ") ? [Number(one.slice(6))] : []
      ),
  };
};
const said = ({ logs }: { logs: string[] }) => logs.join("\n");
const failure = (run: Promise<unknown>): Promise<string> =>
  run.then(
    () => "it did not fail",
    (error: Error) => error.message
  );

describe("trashing", () => {
  test("the list goes, and nothing else; trash is off and Construction closed", async () => {
    const run = sim({ at: "world" });
    expect(await run.trash()).toEqual({ trashed: 3, end: "trashed" });
    expect(run.gone()).toEqual(GONE);
    expect(run.cogs.did).toHaveLength(3);
    expect(run.screen.at).toBe("world");
    expect(run.cogs.switches.trash).toBe(false);
    expect(run.cogs.display).toBe(0);
    expect(run.cleanups.size).toBe(0);
  });

  test("the same with the letters on the Cogs a pixel closer", async () => {
    const run = sim({ letterSpacing: -1 });
    await run.trash();
    expect(run.gone()).toEqual(GONE);
  });

  test("a long list: few Frames a page, and with trash on only listed Cogs are clicked", async () => {
    const run = sim({ list: listed(job.trashable) });
    const { game } = run.deps;
    const letterReads: number[] = [];
    let oneByOne = 0;
    const withTrashOn: { x: number; y: number }[] = [];
    run.deps.game = {
      ...game,
      readText: (request) => {
        oneByOne += request.region.width === 1 ? 1 : 0;
        return game.readText(request);
      },
      readTexts: (request) => {
        letterReads.push(run.cogs.page);
        return game.readTexts(request);
      },
      click: (point) => {
        if (run.cogs.switches.trash) {
          withTrashOn.push(point);
        }
        return game.click(point);
      },
    };
    expect((await run.trash()).trashed).toBe(job.trashable.length);
    expect(run.gone().toSorted((a, b) => a - b)).toEqual([...job.trashable]);
    expect(run.cogs.did).not.toContain("trash all 15");
    expect(
      withTrashOn.filter(({ x, y }) => x !== TRASH.x || y !== TRASH.y)
    ).toEqual(run.gone().map(cogPoint));
    expect(oneByOne).toBe(0);
    // Cogs of the list lie on pages 1 to 7. Twice a page in each display, over
    // the pages back and forth.
    const there = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7];
    expect(letterReads).toEqual([...there, ...there.toReversed(), ...there]);
    expect(
      run.screen.clicks.filter((click) => click.startsWith("page"))
    ).toHaveLength(4 * 6);
  });

  test("a display mode that a stopped Run left is not taken for the player's", async () => {
    const run = sim({ display: 1 });
    run.memory.borrowsDisplay("none");
    await run.trash();
    expect(run.cogs.display).toBe(0);
  });

  test("a lost click is sent again", async () => {
    const run = sim({
      loses: (click, nth) => click.startsWith("point") && nth === 1,
    });
    expect((await run.trash()).trashed).toBe(3);
    expect(run.gone()).toEqual(GONE);
  });

  test("the places are remembered as free, and the board is planned with that", async () => {
    const run = sim();
    await run.trash();
    const known = run.memory.now(saved, 0)!;
    expect(LIST.map((place) => known.layout[place])).toEqual(
      LIST.map(() => EMPTY)
    );
    const { layout } = planCogs(known.save, "auto", {
      layout: known.layout,
      steps: STEPS,
    });
    expect(layout.filter((id) => LIST.includes(id))).toEqual([]);
  });

  test("a second press waits for a Save that shows them gone", async () => {
    const run = sim();
    await run.trash();
    expect(await run.trash()).toEqual({ trashed: 0, end: "no Save" });
    expect(run.gone()).toHaveLength(3);
  });
});

describe("what is not trashed", () => {
  test("a Cog that is not Surplus by the newest Save", async () => {
    const kept = account.layout.findIndex(
      (id, place) =>
        place >= 108 &&
        id !== EMPTY &&
        account.cogs[id]!.kind !== "small" &&
        !job.trashable.includes(place)
    );
    const run = sim({ list: listed([kept, LIST[0]!]) });
    await run.trash();
    expect(run.gone()).toEqual([LIST[0]!]);
    expect(said(run)).toContain("1 Cog of the list stays");
  });

  test("another Cog than the listed one on its place", async () => {
    const [one] = listed([LIST[0]!]);
    const run = sim({
      list: [{ ...one!, own: { ...one!.own, buildRate: 5 } }],
    });
    expect((await run.trash()).end).toBe("nothing to do");
    expect(run.screen.clicks).toEqual([]);
  });

  test("anything, after a Cog was moved by hand since the Save", async () => {
    const layout = [...account.layout];
    const [a] = LIST;
    const b = account.layout.findIndex(
      (id, place) => place > a! && place >= 108 && id !== EMPTY && id !== a
    );
    [layout[a!], layout[b]] = [layout[b]!, layout[a!]!];
    const run = sim({ layout, list: listed(job.trashable) });
    expect((await run.trash()).end).toBe("doubt");
    expect(run.gone()).toEqual([]);
    expect(run.screen.clicks).not.toContain("switch trash");
    expect(said(run)).toContain("nothing trashed: the Cog on");
    // The next Run needs a newer Save.
    expect(run.memory.now(saved, 0)).toBeNull();
  });

  test("anything, when two listed Cogs lie on each other's places", async () => {
    const [a, b] = job.trashable.filter(
      (place) => account.cogs[place]!.name === account.cogs[LIST[0]!]!.name
    ) as [number, number];
    const layout = account.layout.with(a, b).with(b, a);
    const run = sim({ layout, list: listed(job.trashable) });
    expect((await run.trash()).end).toBe("doubt");
    expect(run.gone()).toEqual([]);
    expect(run.screen.clicks).not.toContain("switch trash");
    expect(said(run)).toContain(`the Cog on ${placeText(a)} does not show`);
  });

  test("anything, when the numbers hold only on the first look", async () => {
    const run = sim();
    const { game } = run.deps;
    let reads = 0;
    run.deps.game = {
      ...game,
      readTexts: async (request) => {
        const { texts } = await game.readTexts(request);
        reads++;
        return {
          texts: reads % 2 === 1 ? texts : texts.map(() => "?"),
          frame: String(reads),
        };
      },
    };
    expect((await run.trash()).end).toBe("doubt");
    expect(run.screen.clicks).not.toContain("switch trash");
  });

  test.each(["buildRate", "flaggyRate", "exp"])(
    "anything, when the number for %s does not read",
    async (mode) => {
      const run = sim({ covered: (read) => read === `number ${mode}` });
      expect((await run.trash()).end).toBe("doubt");
      expect(run.gone()).toEqual([]);
      expect(run.screen.at).toBe("world");
    }
  );

  test("a Cog collected since the Save", async () => {
    const run = sim();
    run.memory.collected(saved, 100, run.deps.now());
    expect((await run.trash()).end).toBe("no Save");
    expect(run.screen.clicks).toEqual([]);
  });

  test("anything by an empty list", async () => {
    const run = sim({ list: [] });
    expect((await run.trash()).end).toBe("nothing to do");
    expect(run.waits()).toBe(0);
  });
});

test("after a change it waits for the Save that shows it", async () => {
  const run = sim({ later: raw({ PlayedOn: 1 }) });
  run.memory.forgetGame(run.deps.now());
  expect((await run.trash()).trashed).toBe(3);
  expect(run.waits()).toBe(1);
});

describe("with trash on", () => {
  test("a click that does not show closes Construction", async () => {
    const run = sim({ loses: (click) => click.startsWith("point") });
    expect(await failure(run.trash())).toContain("nothing changed");
    expect(run.screen.at).toBe("world");
    expect(run.memory.now(saved, 0)).toBeNull();
  });

  test("a stop closes Construction first", async () => {
    const run = sim();
    const click = run.deps.game.click;
    run.deps.game.click = async (point, options) => {
      if (run.gone().length === 1) {
        throw new Error("stopped");
      }
      return click(point, options);
    };
    await failure(run.trash());
    expect(run.gone()).toHaveLength(1);
    expect(run.cleanups.size).toBe(1);
    // It failed to close with the Game of the Run, which sends nothing more.
    expect(run.screen.at).toBe("construction");
    run.deps.game.click = click;
    for (const cleanup of run.cleanups) {
      await cleanup(run.deps.game);
    }
    expect(run.screen.at).not.toBe("construction");
    expect(said(run)).toContain("so trash is off");
  });
});

test("the daily gift bar is not clicked, and the Cogs go all the same", async () => {
  const run = sim({ at: "world", giftBar: true });
  await run.trash();
  expect(run.cogs.did).toHaveLength(LIST.length);
  expect(run.screen.clicks).not.toContain("gift");
});

// The game turned two pages on one click of an arrow (ADR 0084, #627).
describe("a page that turns twice", () => {
  /** A Cog of page 2 to trash, and on page 3, at the same place, its double:
   *  the same picture and the same numbers. */
  const names = JSON.parse(sampleSave.data.CogO) as string[];
  const numbers = JSON.parse(sampleSave.data.CogM) as Record<string, unknown>;
  const from = LIST[0]!;
  const place = 125;
  const DOUBLE = place + 15;
  for (const to of [place, DOUBLE]) {
    names[to] = names[from]!;
    numbers[to] = structuredClone(numbers[from]);
  }
  const data = { CogO: JSON.stringify(names), CogM: JSON.stringify(numbers) };
  const doubled = sampleConstruction({
    ...sampleSave.data,
    ...GEM_SHOP,
    ...data,
  });
  const cogs = constructionCogs(doubled);
  const plan = boardJob({
    known: { save: doubled, layout: cogs.layout },
    goal: "auto",
    given: null,
    steps: STEPS,
  });
  const twice = (options: Partial<Parameters<typeof sim>[0]>) =>
    sim({
      raw: raw(data),
      plan,
      list: [listedCog(place, cogs.cogs[place]!)],
      laid: { save: doubled, layout: cogs.layout },
      frameMs: 60,
      ...options,
    });

  test("the double is Surplus too, and looks the same", async () => {
    const run = twice({ turns: undefined });
    expect(await run.trash()).toEqual({ trashed: 1, end: "trashed" });
    expect(run.gone()).toEqual([place]);
  });

  // The recorded one came 60 ms after the page wanted; a stall takes longer.
  test.each([
    ["at once", [0, 0]],
    ["late", [40, 100]],
    ["late, in a stall", [40, 1000]],
    ["later still", [40, 1400]],
  ])("%s: only the Cog of the named page goes", async (_, turns) => {
    // Any one of the clicks on an arrow, also the last before trash goes on.
    // From page 1 to 2 and back, for each number and then to trash.
    for (let bad = 1; bad <= 7; bad++) {
      const run = twice({
        list: [
          listedCog(from, cogs.cogs[from]!),
          listedCog(place, cogs.cogs[place]!),
        ],
        turns: (nth) => (nth === bad ? turns : [0]),
      });
      await run.trash();
      expect([bad, run.cogs.did]).toEqual([
        bad,
        [`trash ${place}`, `trash ${from}`],
      ]);
      expect(run.cogs.switches.trash).toBe(false);
    }
  });

  test.each(["before the click", "after the click"])(
    "with trash on, %s: trash goes off, the page back, and the Cogs are proven again",
    async (when) => {
      let isDone = false;
      const second = from;
      const run = twice({
        list: [
          listedCog(place, cogs.cogs[place]!),
          listedCog(second, cogs.cogs[second]!),
        ],
        onClick: (click, state) => {
          const isIt =
            when === "before the click"
              ? click === "switch trash" && !state.switches.trash
              : click.startsWith("point");
          if (isIt && state.page === 2 && !isDone) {
            isDone = true;
            // Right after this click.
            queueMicrotask(() => {
              state.page = 3;
            });
          }
        },
      });
      expect(await run.trash()).toEqual({ trashed: 2, end: "trashed" });
      expect(isDone).toBe(true);
      expect(run.gone().sort((a, b) => a - b)).toEqual([second, place]);
      expect(run.cogs.did).toHaveLength(2);
      const { clicks } = run.screen;
      // The turn back from page 3; the last one is the way to page 1.
      const back = clicks.indexOf("page back", clicks.indexOf("switch trash"));
      const isOff = clicks
        .slice(0, back)
        .filter((click) => click === "switch trash").length;
      expect(isOff % 2).toBe(0);
      expect(said(run)).toMatch(
        /page 3 of the Spare places shows, not 2: .*turn back/
      );
      // All three numbers are read again.
      const proven = clicks.slice(back, clicks.indexOf("switch trash", back));
      expect(proven.filter((click) => click === "display")).toHaveLength(4);
    }
  );

  test.each([0, 1, 2, 3, 4, 5])(
    "during the proof, before letter read %i: the page is turned back and proven anew",
    async (nth) => {
      const run = twice({});
      const { game } = run.deps;
      let reads = 0;
      const provenOn: number[] = [];
      run.deps.game = {
        ...game,
        readTexts: (request) => {
          // The double on page 3 shows the same picture and numbers.
          if (reads++ === nth) {
            run.cogs.page = 3;
          }
          provenOn.push(run.cogs.page);
          return game.readTexts(request);
        },
      };
      expect(await run.trash()).toEqual({ trashed: 1, end: "trashed" });
      expect(run.cogs.did).toEqual([`trash ${place}`]);
      expect(said(run)).toContain(
        "page 3 of the Spare places shows, not 2: turn back"
      );
      // Each of the three numbers holds twice on the named page.
      expect(provenOn.filter((page) => page === 2).length).toBeGreaterThan(5);
    }
  );

  test("a page that never stays: nothing goes, and trash is off", async () => {
    const run = twice({ turns: () => [0, 0] });
    await failure(run.trash());
    expect(run.gone()).toEqual([]);
    expect(run.cogs.did).toEqual([]);
    expect(run.screen.at).toBe("world");
  });
});

test("started with trash on, it is switched off before all else", async () => {
  const run = sim({ switches: { trash: true } });
  await run.trash();
  expect(run.screen.clicks.slice(0, 2)).toEqual(["lava", "switch trash"]);
  expect(run.gone()).toEqual(GONE);
});
