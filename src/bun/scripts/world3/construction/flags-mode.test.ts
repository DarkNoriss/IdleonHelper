import { describe, expect, test } from "bun:test";
import sampleSave from "../../../../../docs/game-data/sample-save.json";
import { cogSlotPrice } from "../../../../shared/construction/cog-slots";
import type { RawJson } from "../../../../types/raw-json";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { runFlags } from "./flags-mode";
import { type CogsOptions, createCogsSim } from "./testing/cogs-sim";

const OPEN = -11;

/** A Save in which these Cog slots are locked, with what is in them. */
const savedWith = (
  locked: Record<number, unknown>,
  flags: number[],
  data: Record<string, unknown> = {}
): RawJson =>
  ({
    ...sampleSave,
    data: {
      ...sampleSave.data,
      FlagU: JSON.stringify(
        Array.from({ length: 252 }, (_, slot) =>
          slot >= 120 ? 0 : (locked[slot] ?? OPEN)
        )
      ),
      FlagP: JSON.stringify([...flags, -1, -1, -1, -1].slice(0, 4)),
      ...data,
    },
  }) as unknown as RawJson;

/** Corners and edges of the Cog board. By price: 28 (25), 4 and 7 (100 000),
 *  3 (300 000), 1 (5e7), 0 (2.5e8). */
const LOCKED = { 28: 10, 4: 50, 7: 20, 3: 0, 1: 0, 0: 0 };
const PLANNED = [28, 4, 7, 3];

const sim = (options: Partial<CogsOptions> = {}) => {
  const locked = options.locked ?? LOCKED;
  const flags = options.flags ?? [];
  return createCogsSim({
    save: savedWith(locked, flags),
    ...options,
    locked,
    flags,
  });
};
const standing = ({ cogs }: ReturnType<typeof sim>) =>
  [...cogs.flags].sort((a, b) => a - b);
const inOrder = (slots: number[]) => [...slots].sort((a, b) => a - b);

const failure = (run: Promise<void>): Promise<string> =>
  run.then(
    () => "it did not fail",
    (error: Error) => error.message
  );
const said = ({ logs }: ReturnType<typeof sim>) => logs.join("\n");
/** What a Run leaves behind, however it ends. */
const expectClean = ({ screen, cogs }: ReturnType<typeof sim>) => {
  expect(screen.at).toBe("world");
  expect(cogs.switches.trash).toBe(false);
};

describe("a Run", () => {
  test("from any map: opens the Cogs tab and places every Flag, the cheapest first", async () => {
    const run = sim({ at: "world", tab: "buildings" });
    await runFlags(run.deps);
    expect(run.cogs.did).toEqual(PLANNED.map((slot) => `flag on ${slot}`));
    expect(run.cogs.switches.placeFlags).toBe(false);
    expect(said(run)).toContain("Flag placed on row 3, column 5");
    expectClean(run);
  });

  test("moves a Flag from a place that is not planned, one at a time", async () => {
    const run = sim({ flags: [0, 1, 4, 7] });
    await runFlags(run.deps);
    expect(standing(run)).toEqual(inOrder(PLANNED));
    expect(run.cogs.did.map((one) => one.split(" ")[1])).toEqual([
      "off",
      "on",
      "off",
      "on",
    ]);
  });

  test("a Flag on a planned place is not touched, however full it is", async () => {
    const run = sim({ flags: [28, 4, 7, 0] });
    await runFlags(run.deps);
    expect(run.cogs.did).toEqual(["flag off 0", "flag on 3"]);
    expect(run.screen.clicks).not.toContain("slot 28");
    expect(run.screen.clicks).not.toContain("slot 4");
    expect(run.screen.clicks).not.toContain("slot 7");
  });

  test("with every Flag in its place it switches nothing", async () => {
    const run = sim({ flags: PLANNED });
    await runFlags(run.deps);
    expect(run.cogs.did).toEqual([]);
    expect(run.screen.clicks.filter((click) => click !== "lava")).toEqual([
      "close",
    ]);
    expect(said(run)).toContain("nothing to do: every Flag stands");
  });

  test("a full Flag opens its place on the screen, then goes to the next one", async () => {
    const run = sim({
      locked: { ...LOCKED, 28: cogSlotPrice(28) },
      flags: PLANNED,
    });
    await runFlags(run.deps);
    expect(run.cogs.did).toEqual(["open 28", "flag on 1"]);
    expect(said(run)).toContain("open now: row 3, column 5");
  });

  test("a Flag the Save has as full stays while the screen shows its place locked", async () => {
    const run = sim({
      locked: LOCKED,
      flags: PLANNED,
      save: savedWith({ ...LOCKED, 28: cogSlotPrice(28) + 1 }, PLANNED),
    });
    await runFlags(run.deps);
    expect(run.cogs.did).toEqual([]);
  });

  test("the screen says where the Flags stand, not the Save", async () => {
    const run = sim({ flags: PLANNED, save: savedWith(LOCKED, [0, 1]) });
    await runFlags(run.deps);
    expect(run.cogs.did).toEqual([]);
  });

  test("a Cog slot that opened since the Save gets no Flag", async () => {
    const { 28: _, ...locked } = LOCKED;
    const run = sim({ locked, save: savedWith(LOCKED, []) });
    await runFlags(run.deps);
    expect(standing(run)).toEqual([1, 3, 4, 7]);
  });

  test("a lock the Save does not give is read from the screen", async () => {
    const run = sim({ save: savedWith({ ...LOCKED, 28: "x" }, []) });
    await runFlags(run.deps);
    expect(standing(run)).toEqual(inOrder(PLANNED));
  });

  test("trash and the Cog shelf are switched off before anything else", async () => {
    const run = sim({ switches: { trash: true, shelf: true } });
    await runFlags(run.deps);
    const [first, second, third] = run.screen.clicks.filter(
      (click) => click !== "lava"
    );
    expect([first, second, third]).toEqual([
      "switch trash",
      "switch shelf",
      "switch placeFlags",
    ]);
    expect(standing(run)).toEqual(inOrder(PLANNED));
  });

  test("fewer locked Cog slots than Flags", async () => {
    const run = sim({ locked: { 3: 5, 1: 0 }, flags: [1] });
    await runFlags(run.deps);
    expect(run.cogs.did).toEqual(["flag on 3"]);
  });
});

describe("Side columns", () => {
  test("their Cog slots get Flags like those of the board", async () => {
    const locked = { 96: 0, 97: 0, 118: 0, 119: 0 };
    const run = sim({ locked, flags: [118] });
    await runFlags(run.deps);
    expect(standing(run)).toEqual([96, 97, 118, 119]);
  });

  /** Grid square 89 without a level. */
  const LOCKED_COLUMNS = {
    Research: JSON.stringify([Array.from({ length: 240 }, () => 0)]),
  };

  test("get none while they are locked", async () => {
    const locked = { 3: 0, 96: 0, 97: 0 };
    const run = sim({ locked, save: savedWith(locked, [], LOCKED_COLUMNS) });
    await runFlags(run.deps);
    expect(standing(run)).toEqual([3]);
  });

  test("locked and with the board all open, it ends with that and no input", async () => {
    const locked = { 96: 0, 97: 0 };
    const run = sim({ locked, save: savedWith(locked, [], LOCKED_COLUMNS) });
    await runFlags(run.deps);
    expect(run.screen.clicks).toEqual([]);
    expect(said(run)).toMatch(/nothing to do: .*Side columns are locked/);
  });
});

describe("without anything to do", () => {
  test("no locked Cog slot: ends with that and no input", async () => {
    const run = sim({ locked: {} });
    await runFlags(run.deps);
    expect(run.screen.clicks).toEqual([]);
    expect(said(run)).toContain("nothing to do: every Cog slot is open");
  });

  test("no Save: says so, without input", async () => {
    const run = sim({ save: null });
    await runFlags(run.deps);
    expect(run.screen.clicks).toEqual([]);
    expect(said(run)).toContain("no Save yet");
  });
});

describe("a click the game loses", () => {
  test.each([
    ["on Place Flags", "switch placeFlags"],
    ["that selects a Flag", "slot 0"],
    ["that places a Flag", "slot 3"],
    ["that lets go of the box", "neutral"],
  ])("%s goes out again", async (_, lost) => {
    const run = sim({
      flags: [28, 4, 7, 0],
      loses: (click, nth) => click === lost && nth === 1,
    });
    await runFlags(run.deps);
    expect(run.cogs.did).toEqual(["flag off 0", "flag on 3"]);
    expectClean(run);
  });
});

describe("a screen that does not read", () => {
  test("a planned place: names it, places nothing there, closes Construction", async () => {
    const run = sim({ covered: (read) => read === "slot 4" });
    expect(await failure(runFlags(run.deps))).toContain("row 1, column 5");
    expect(run.screen.clicks).not.toContain("slot 4");
    expectClean(run);
  });

  test("the tab is opened anew once, which clears what lies over a place", async () => {
    let isOver = true;
    const run = sim({
      covered: (read) => read === "slot 4" && isOver,
      onClick: (click) => {
        isOver = isOver && click !== "tab cogs";
      },
    });
    await runFlags(run.deps);
    expect(standing(run)).toEqual(inOrder(PLANNED));
  });

  test("a place no Flag is meant for does not stop it", async () => {
    const run = sim({ covered: (read) => read === "slot 0" });
    await runFlags(run.deps);
    expect(standing(run)).toEqual(inOrder(PLANNED));
  });

  test("a Flag that stands on a place that does not read: moves none", async () => {
    const run = sim({
      flags: [0, 4],
      covered: (read) => read === "slot 0",
    });
    expect(await failure(runFlags(run.deps))).toContain("2 Flags are placed");
    expect(run.cogs.did).toEqual([]);
    expectClean(run);
  });

  test("the count of the Flags: moves none", async () => {
    const run = sim({ covered: (read) => read === "count" });
    expect(await failure(runFlags(run.deps))).toContain("Flags Placed");
    expect(run.cogs.did).toEqual([]);
    expectClean(run);
  });

  test("trash: clicks no place", async () => {
    const run = sim({ covered: (read) => read === "switch trash" });
    expect(await failure(runFlags(run.deps))).toContain("trash");
    expect(run.screen.clicks.join()).not.toContain("slot");
    expect(run.screen.at).toBe("world");
  });
});

test("a stopped Run sends nothing more", async () => {
  let clicks = 0;
  const run = sim({
    onClick: (click) => {
      if (click === "slot 4") {
        throw new OperationCancelledError();
      }
      clicks++;
    },
  });
  expect(await failure(runFlags(run.deps))).toContain("cancelled");
  expect(run.screen.clicks.filter((click) => click !== "lava")).toHaveLength(
    clicks
  );
  expect(run.screen.at).toBe("construction");
});
