// Research, Minehead and the Sushi Station after an app start on one data folder
// (#723, #740, ADR 0110, 0115): the app's own memories, and what each Auto knows
// of the others' character
// before any Run.

import {
  afterAll,
  beforeEach,
  describe,
  expect,
  mock,
  setSystemTime,
  test,
} from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { QueueItem } from "@/types/scripts";
import { runContext } from "../../utils/run-context";
import { mapName } from "../_shared/away/away";

const userData = mkdtempSync(join(tmpdir(), "left-character-"));
afterAll(() => rmSync(userData, { recursive: true, force: true }));
mock.module("electrobun/bun", () => ({
  BuildConfig: {},
  PATHS: { RESOURCES_FOLDER: "resources" },
  Utils: { paths: { userData } },
}));

const fileOf = (feature: string) =>
  join(userData, feature, "left-character.json");
const leave = (feature: string, itemId: string) => {
  mkdirSync(join(userData, feature), { recursive: true });
  writeFileSync(
    fileOf(feature),
    JSON.stringify({
      version: 1,
      stranded: { character: 2, on: [300], home: 251, auto: "on" },
      itemId,
      writtenAt: Date.now(),
    })
  );
};
leave("research", "research-1");
leave("minehead", "minehead-1");
leave("sushi", "sushi-1");

const { default: research } = await import("./research/research-script");
const { default: minehead } = await import("./minehead/minehead-script");
const { default: sushi } = await import("./sushi-station/sushi-script");
const { leftCharacter } = await import("./minehead/app-memory");
const { researchAfterRestart, researchLeft } =
  await import("./research/app-memory");
const { HONOURED_MS } = await import("../_shared/away/kept-stranded");
const { sushiLeft } = await import("./sushi-station/app-memory");
const {
  awayForMinehead,
  awayForResearch,
  awayForSushi,
  mineheadHasCharacter,
  researchHasCharacter,
  sushiHasCharacter,
} = await import("./who-has-character");
const { getState, setState } = await import("../../state-hub");

const queued = (...items: Pick<QueueItem, "itemId" | "args">[]) =>
  setState("queue", {
    engineState: "idle",
    runningItem: null,
    queue: items as QueueItem[],
  });
beforeEach(() => queued());

test("Minehead leaves the character that Research left alone, before Research ran", () => {
  expect(getState("researchAuto")).toMatchObject({
    sessionId: "research-1",
    leftFrom: 251,
  });
  queued({ itemId: "research-1", args: ["auto"] });
  expect(researchHasCharacter(2)).toContain("Research took the character");
  expect(researchHasCharacter(3)).toBeNull();
  queued();
  expect(researchHasCharacter(2)).toBeNull();
});

test("Research leaves the character that Minehead left alone, while Minehead brings it back", () => {
  queued({ itemId: "minehead-1", args: ["auto", { play: false }] });
  expect(mineheadHasCharacter(2)).toContain("Minehead took the character");
  expect(mineheadHasCharacter(3)).toBeNull();
  queued({ itemId: "minehead-1", args: ["auto", { play: false, buy: false }] });
  expect(mineheadHasCharacter(2)).toBeNull();
  queued();
  expect(mineheadHasCharacter(2)).toBeNull();
});

test("the Sushi page has the way home that an earlier start of the app kept (#753)", () => {
  const LEFT = {
    on: [mapName(300)],
    home: mapName(251),
    auto: "on",
  } as const;
  const left = getState("sushiLeft")!;
  expect(left).toMatchObject({ ...LEFT, on: [...LEFT.on] });
  // Written as this file started, and followed for a day.
  expect(Math.abs(left.until - HONOURED_MS - Date.now())).toBeLessThan(60_000);
  const stranded = sushiLeft.get()!;
  sushiLeft.set(null);
  expect(getState("sushiLeft")).toBeNull();
  runContext.run({ runId: "sushi-1" } as never, () => sushiLeft.set(stranded));
  expect(getState("sushiLeft")).toMatchObject({ ...LEFT, on: [...LEFT.on] });
});

test("the others leave the character that the Sushi Station left alone, while it is in the Queue", () => {
  queued({ itemId: "sushi-1", args: ["auto"] });
  expect(sushiHasCharacter(2)).toContain("The Sushi Station took");
  expect(sushiHasCharacter(3)).toBeNull();
  expect(awayForResearch(2)).toContain("The Sushi Station took");
  expect(awayForMinehead(2)).toContain("The Sushi Station took");
  expect(awayForSushi(2)).toBeNull();
  queued();
  expect(sushiHasCharacter(2)).toBeNull();
});

describe("the Sushi Station waits", () => {
  const RESEARCH =
    "Research took the character off its map and brings it back first";
  const MINEHEAD =
    "Minehead took the character off its map and brings it back first";

  test("for Research's record while its item is in the Queue", () => {
    queued({ itemId: "research-1", args: ["auto"] });
    expect(awayForSushi(2)).toBe(RESEARCH);
  });

  test("not for Research's record once its item is gone", () => {
    expect(awayForSushi(2)).toBeNull();
  });

  /** A Run of Research that the freeze cut off on its way. */
  const cutOffResearch = async (itemId: string): Promise<void> => {
    const before = await researchAfterRestart.beforeMode(itemId, {} as never);
    before!.wayHome!.leaves({
      character: 3,
      map: 251,
      end: 251,
      auto: "on",
      place: () => "the town",
    });
    researchAfterRestart.cutOff(itemId, true);
  };

  test("for the way home that a cut-off Run of Research kept, while its item is in the Queue", async () => {
    queued({ itemId: "research-2", args: ["auto"] });
    await cutOffResearch("research-2");
    // The record is of character 2: only the kept way speaks here.
    expect(awayForSushi(3)).toBe(RESEARCH);
  });

  test("not for that way home once its item is gone", async () => {
    queued({ itemId: "research-3", args: ["auto"] });
    await cutOffResearch("research-3");
    expect(awayForSushi(3)).toBe(RESEARCH);
    queued();
    expect(awayForSushi(3)).toBeNull();
  });

  test("for Minehead's record while its item is in the Queue", () => {
    queued({ itemId: "minehead-1", args: ["auto"] });
    expect(awayForSushi(2)).toBe(MINEHEAD);
  });

  test("not for Minehead's record once its item is gone", () => {
    expect(awayForSushi(2)).toBeNull();
  });
});

test("two that left the character never wait for each other", () => {
  const research = { itemId: "research-1", args: ["auto"] };
  const minehead = { itemId: "minehead-1", args: ["auto"] };
  const station = { itemId: "sushi-1", args: ["auto"] };
  queued(minehead, station);
  expect(awayForMinehead(2)).toBeNull();
  expect(awayForSushi(2)).toContain("Minehead took");
  // Research with a record of its own does not ask.
  queued(research, minehead, station);
  expect(awayForMinehead(2)).toContain("Research took");
  expect(awayForSushi(2)).toContain("Research took");
});

describe("Research's record is gone, and its page still has the map", () => {
  const all = () =>
    queued(
      { itemId: "research-1", args: ["auto"] },
      { itemId: "minehead-1", args: ["auto"] },
      { itemId: "sushi-1", args: ["auto"] }
    );
  const pageHasMap = () =>
    expect(getState("researchAuto")).toMatchObject({ leftFrom: 251 });

  test("after a pause: Research waits for the others, and they not for it", () => {
    all();
    const left = researchLeft.get()!;
    // What the player's stop does.
    researchLeft.set(null, "");
    pageHasMap();
    expect(awayForResearch(2)).toContain("Minehead took");
    expect(awayForMinehead(2)).toBeNull();
    queued(
      { itemId: "research-1", args: ["auto"] },
      { itemId: "sushi-1", args: ["auto"] }
    );
    expect(awayForResearch(2)).toContain("The Sushi Station took");
    expect(awayForSushi(2)).toBeNull();
    researchLeft.set(left, "research-1");
  });
});

test("a Game restart keeps the records of Research, Minehead and the Sushi Station and marks them, in memory and on disk", () => {
  const record = (feature: string) =>
    JSON.parse(readFileSync(fileOf(feature), "utf8")) as {
      writtenAt: number;
    };
  const FEATURES = ["research", "minehead", "sushi"];
  const before = FEATURES.map(record);
  research.onGameRestarted?.();
  minehead.onGameRestarted?.();
  sushi.onGameRestarted?.();
  for (const left of [researchLeft, leftCharacter, sushiLeft]) {
    expect(left.get()).toEqual({
      character: 2,
      on: [300],
      home: 251,
      auto: "on",
      gameRestarted: true,
    });
  }
  FEATURES.forEach((feature, i) =>
    expect(record(feature)).toMatchObject({
      stranded: { gameRestarted: true },
      writtenAt: before[i]!.writtenAt,
    })
  );
});

test("a record of Research that grew too old holds up nobody, also when another Auto asks first", () => {
  queued({ itemId: "research-1", args: ["auto"] });
  expect(awayForSushi(2)).toContain("Research took");
  setSystemTime(Date.now() + HONOURED_MS + 60_000);
  try {
    for (const character of [2, 3]) {
      expect(awayForSushi(character)).toBeNull();
      expect(awayForMinehead(character)).toBeNull();
    }
    expect(getState("researchAuto")).toMatchObject({ leftFrom: 251 });
    expect(sushiLeft.get()).toBeNull();
    expect(getState("sushiLeft")).toBeNull();
  } finally {
    setSystemTime();
  }
});
