// The Spice Script on Recordings (ADR 0120): the one use it is asked for, how it
// is confirmed, and that no other Shaker, buy, Cook or drag goes with it.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultContext, parseBoard } from "@/shared/sushi/board";
import { fuelCost } from "@/shared/sushi/optimizer";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { ShakerKind } from "@/shared/sushi/shakers";
import type { RecordedLook, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import { boardRequest } from "./board-reader";
import { createCookMemory } from "./cook";
import { SALT_WAIT_MS, SHAKER_BUTTON, SHAKER_CONFIRM_MS } from "./shakers";
import { runSpice } from "./spice";
import { GLOVE } from "./station";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";
import { stationSim } from "./testing/station-sim";
import {
  boardLook,
  fuelTextLook,
  type PanelCounts,
  panelConfirmLook,
  panelLook,
  readyLooks,
  recording,
  type SaveSpec,
  saveRead,
  slotsOf,
  verifyLook,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-spice-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Three Slots, full. Every Tier was made, so Salt lifts each for sure. */
const FULL = ["46 40 5"];
const LIFTED = ["47 41 6"];
const COUNTS: PanelCounts = [3, 4, 2];
/** Tier Vision and all three Shakers; bucks for a purchase, fuel for a Cook. */
const SAVE: SaveSpec = {
  rows: FULL,
  highestTierEver: 63,
  upgrades: { 43: 1, 6: 3, 17: 1, 18: 1, 19: 1 },
  shakers: [3, 4, 2],
  bucks: 1e30,
  fuel: 1e6,
};

const run = async (
  kind: ShakerKind,
  steps: Recording["steps"],
  save: SaveSpec = SAVE
) => {
  const token = createCancellationToken();
  const replay = createReplayGame(recording(steps, [saveRead(dir, save)]), {
    token,
  });
  const lines: string[] = [];
  const sent: number[] = [];
  const ended = await runSpice(
    {
      game: replay.game,
      save: bindSave(replay.save, token),
      token,
      memory: createCookMemory(),
      overlay: createUpgradeOverlay(),
      log: (_, msg) => lines.push(msg),
      onSend: (at) => sent.push(at),
      now: () => 5_000,
    },
    kind
  ).then(
    (used) => ({ used, error: null }),
    (error: Error) => ({ used: null, error: error.message })
  );
  return { ...ended, input: replay.input, lines, sent };
};

/** The station open, `rows` on the Board and `counts` on the panel. */
const open = (
  counts: PanelCounts = COUNTS,
  rows: readonly string[] = FULL
): RecordedLook[] => [
  ...readyLooks(),
  boardLook(rows),
  fuelTextLook(null),
  panelLook(counts),
];

const click = (kind: ShakerKind) => ({
  op: "click" as const,
  point: SHAKER_BUTTON[kind],
  options: SUSHI_CLICK_OPTIONS,
});

describe("one use, of the Shaker asked for and no other", () => {
  test.each([
    [
      "salt",
      [
        panelConfirmLook(COUNTS, 0, [2, 4, 2]),
        verifyLook(FULL, [0, 1, 2], SALT_WAIT_MS, LIFTED),
      ],
      "Salt — count 3 -> 2; read 3 lifts: 3 of 3 sure",
    ],
    [
      "pepper",
      [panelConfirmLook(COUNTS, 1, [3, 3, 2])],
      "Pepper — count 4 -> 3",
    ],
    [
      "saffron",
      [panelConfirmLook(COUNTS, 2, [3, 4, 1])],
      "Saffron — count 2 -> 1",
    ],
  ] as const)("%s", async (kind, after, line) => {
    const got = await run(kind, [
      { looks: open(), input: click(kind) },
      { looks: [...after] },
    ]);
    expect(got.error).toBeNull();
    expect(got.used).toBe(true);
    expect(got.input).toEqual([click(kind)]);
    expect(got.sent).toEqual([5_000]);
    expect(got.lines.join("\n")).toContain(`sushi-spice: ${line}`);
  });

  test("a free Saffron: the count stays, the bucks change", async () => {
    const got = await run("saffron", [
      { looks: open(), input: click("saffron") },
      { looks: [panelConfirmLook(COUNTS, 2, COUNTS, { after: 2 })] },
    ]);
    expect(got.used).toBe(true);
    expect(got.input).toHaveLength(1);
  });
});

describe("nothing is clicked", () => {
  test("with no use left on the panel, whatever the others have", async () => {
    const got = await run("saffron", [{ looks: open([3, 4, 0]) }]);
    expect(got).toMatchObject({ used: false, input: [], sent: [] });
  });

  test("with a count that does not read: the Run fails and says so", async () => {
    const got = await run("saffron", [{ looks: open([3, 4, null]) }]);
    expect(got.error).toContain("use count of Saffron was not read");
    expect(got.input).toEqual([]);
  });

  test("with a Shaker the Save does not own, before the station opens", async () => {
    const got = await run("pepper", [{ looks: [] }], {
      ...SAVE,
      upgrades: { 43: 1, 17: 1, 19: 1 },
    });
    expect(got.error).toContain("the Pepper Shaker is not owned");
    expect(got.input).toEqual([]);
  });
});

test("a click that changes nothing on screen is not made again: the Run fails", async () => {
  const stamps: RecordedLook = {
    op: "readSlots",
    request: {
      ...boardRequest(),
      until: {
        previous: slotsOf(FULL).slots,
        watch: [0, 1, 2],
        timeoutMs: SHAKER_CONFIRM_MS,
        compare: "pixels",
      },
    },
    result: slotsOf(FULL, true),
  };
  const got = await run("pepper", [
    { looks: open(), input: click("pepper") },
    { looks: [panelConfirmLook(COUNTS, 1, COUNTS), stamps] },
  ]);
  expect(got.error).toContain(
    "Pepper was clicked, but neither its count (4) nor the Board changed"
  );
  expect(got.input).toHaveLength(1);
  expect(got.sent).toHaveLength(1);
});

test.each([
  ["salt", 0],
  ["saffron", 2],
] as const)(
  "a %s that changes nothing on screen fails the Run",
  async (kind, at) => {
    const got = await run(kind, [
      { looks: open(), input: click(kind) },
      {
        looks: [
          panelConfirmLook(COUNTS, at, COUNTS),
          verifyLook(FULL, [0, 1, 2], SALT_WAIT_MS, FULL, true),
        ],
      },
    ]);
    expect(got.error).toContain("was clicked, but neither its count");
    expect(got.input).toHaveLength(1);
  }
);

test.each([
  ["salt", 0, [null, 4, 2]],
  ["pepper", 1, [3, null, 2]],
  ["saffron", 2, [3, 4, null]],
] as const)(
  "a count of %s that no longer reads after the click is no proof of the use",
  async (kind, at, after) => {
    const stamps: RecordedLook = {
      op: "readSlots",
      request: {
        ...boardRequest(),
        until: {
          previous: slotsOf(FULL).slots,
          watch: [0, 1, 2],
          timeoutMs: SHAKER_CONFIRM_MS,
          compare: "pixels",
        },
      },
      result: slotsOf(FULL, true),
    };
    const got = await run(kind, [
      { looks: open(), input: click(kind) },
      {
        looks: [
          panelConfirmLook(COUNTS, at, after),
          verifyLook(FULL, [0, 1, 2], SALT_WAIT_MS, FULL, true),
          stamps,
        ],
      },
    ]);
    expect(got.error).toContain("was clicked, but neither its count");
    expect(got.input).toHaveLength(1);
  }
);

/** The stand-in station: a real Board that takes the Cooks and the drags. */
const COOK_TIER = 4;
const COST = fuelCost(COOK_TIER);
const inStation = async (
  kind: ShakerKind,
  row: string,
  {
    spec = {},
    sim: more = {},
    counts = [3, 4, 2],
  }: {
    spec?: Partial<SaveSpec>;
    sim?: { isMoveOn?: boolean };
    counts?: PanelCounts;
  } = {}
) => {
  const token = createCancellationToken();
  const save: SaveSpec = {
    ...SAVE,
    rows: [row],
    cookTier: COOK_TIER,
    // Heat of the East Wind, so Cook sorts before its Burst.
    upgrades: { ...SAVE.upgrades, 29: 1 },
    fuel: 3 * COST,
    ...spec,
  };
  const replay = createReplayGame(recording([], [saveRead(dir, save)]), {
    token,
  });
  const sim = stationSim(replay.game, {
    board: parseBoard([row]),
    cookTier: COOK_TIER,
    context: defaultContext(63, { wind: true, comboMeter: false }),
    shakers: counts,
    ...more,
  });
  const lines: string[] = [];
  let sent = 0;
  let t = 5_000;
  const used = await runSpice(
    {
      game: sim.game,
      save: bindSave(replay.save, token),
      token,
      settings: { letScriptPickCookTier: false },
      memory: createCookMemory(),
      overlay: createUpgradeOverlay(),
      log: (_, msg) => lines.push(msg),
      onSend: () => sent++,
      now: () => t,
      wait: async (ms) => {
        t += ms;
      },
    },
    kind
  );
  return {
    used,
    inputs: sim.inputs,
    holds: sim.holds,
    lines: lines.join("\n"),
    sent,
  };
};
const press = (kind: ShakerKind) =>
  `click ${SHAKER_BUTTON[kind].x},${SHAKER_BUTTON[kind].y}`;

describe("Salt and Pepper on a Board with empty Slots", () => {
  test.each(["salt", "pepper"] as const)(
    "%s: Cook's fill and its sort, then the one click; no Merge, no buy",
    async (kind) => {
      const got = await inStation(kind, "1 2 4 . .");
      expect(got.inputs.slice(0, 2)).toEqual(["cook", "cook"]);
      expect(got.inputs.at(-1)).toBe(press(kind));
      const between = got.inputs.slice(2, -1);
      expect(between.length).toBeGreaterThan(0);
      expect(between.every((i) => i.startsWith("swap "))).toBe(true);
      expect(got.used).toBe(true);
      expect(got.sent).toBeGreaterThan(0);
    }
  );

  test("the fill holds the Cook button, as Cook's does (#829)", async () => {
    const got = await inStation("salt", "1 2 5 . . . . . . . .", {
      spec: {
        fuel: 9 * COST,
        // Fuel Capacity for all of it.
        upgrades: { ...SAVE.upgrades, 29: 1, 1: 200, 2: 200, 3: 200 },
      },
    });
    expect(got.inputs.slice(0, 8)).toEqual(Array(8).fill("cook"));
    // One press that is read, then one hold for the other 7.
    expect(got.holds).toHaveLength(2);
    expect(got.used).toBe(true);
  });

  test("with fuel for one Cook of two it sends nothing and says so", async () => {
    const got = await inStation("salt", "1 2 4 . .", {
      spec: { fuel: 1.5 * COST },
    });
    expect(got).toMatchObject({ used: false, inputs: [], sent: 0 });
    expect(got.lines).toContain(
      "Salt waits for a full Board: the fuel is there for 1 of the 2 Cooks"
    );
  });

  test("with no use left it Cooks nothing", async () => {
    const got = await inStation("pepper", "1 2 4 . .", { counts: [3, 0, 2] });
    expect(got).toMatchObject({ used: false, inputs: [] });
    expect(got.lines).toContain("no Pepper use left");
  });

  test("Saffron needs no full Board: one click and no Cook", async () => {
    const got = await inStation("saffron", "1 2 4 . .");
    expect(got.inputs).toEqual([press("saffron")]);
  });
});

test("MOVE is turned off before the Shaker is clicked", async () => {
  const got = await inStation("saffron", "1 2 4 4 4", {
    sim: { isMoveOn: true },
  });
  expect(got.inputs).toEqual([`click ${GLOVE.x},${GLOVE.y}`, press("saffron")]);
});

test("with Shake N' Bake and no room for its fuel, a use waits", async () => {
  // Shake N' Bake owned, Overtuned Fuel not, and the fuel at its cap.
  const spec = {
    fuel: 1e12,
    upgrades: { ...SAVE.upgrades, 20: 10, 1: 200 },
  };
  const got = await inStation("saffron", "1 2 4 4 4", { spec });
  expect(got).toMatchObject({ used: false, inputs: [] });
  expect(got.lines).toContain("Shake N' Bake adds 1 h of fuel");
});
