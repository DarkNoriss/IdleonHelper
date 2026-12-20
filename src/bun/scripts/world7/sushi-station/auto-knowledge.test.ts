// Auto's Knowledge tab on Recordings (#251, ADR 0013): after the park, a
// pending level opens the BONUS tab until no "LEVEL UP" badge is left, then
// the SUSHI tab comes back; no level pending, no tab.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUpgradeOverlay } from "@/shared/sushi/overlay";
import type { SushiSettings } from "@/types/scripts";
import type { RecordedInput, Recording } from "../../../game/recording";
import { createReplayGame } from "../../../game/replay-game";
import { bindSave } from "../../../save/run-save";
import { createCancellationToken } from "../../../utils/cancellation-token";
import {
  type AutoMemory,
  COOK_BUTTON,
  COOK_WAIT_MS,
  createAutoMemory,
  runAutoCycle,
} from "./auto";
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";
import {
  badgeLook,
  boardLook,
  firesLook,
  fuelBarLook,
  gloveLook,
  readyLooks,
  recording,
  type SaveSpec,
  BONUS_TAB_POINT,
  SUSHI_TAB_POINT,
  saveRead,
  tabLook,
  tabWaitLook,
  verifyLook,
} from "./testing/sushi-recording";

const dir = mkdtempSync(join(tmpdir(), "sushi-auto-knowledge-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NOW = 5_000;

/** Settings that keep the shop and the Fires out of a Recording. */
const noShop: SushiSettings = {
  letAutoBuyUpgrades: false,
  letAutoSetFires: false,
};

const run = async (rec: Recording, memory: AutoMemory = createAutoMemory()) => {
  const token = createCancellationToken();
  const replay = createReplayGame(rec, { token });
  const lines: { level: string; msg: string }[] = [];
  const cycle = await runAutoCycle({
    game: replay.game,
    save: bindSave(replay.save, token),
    token,
    settings: noShop,
    overlay: createUpgradeOverlay(),
    memory,
    log: (level, msg) => lines.push({ level, msg }),
    now: () => NOW,
    pause: async () => {},
  });
  return { replay, lines, cycle };
};

const click = (point: { x: number; y: number }): RecordedInput => ({
  op: "click",
  point,
  options: SUSHI_CLICK_OPTIONS,
});

/** A tab label click: a plain click. */
const tabClick = (point: { x: number; y: number }): RecordedInput => ({
  op: "click",
  point,
});

/** Tier Vision owned, max Cook tier 4: a full Board with no pair, no fuel. */
const parked = ["7 6 5"];
const playing = (spec: Partial<SaveSpec>): SaveSpec => ({
  rows: parked,
  upgrades: { 43: 1, 6: 3 },
  highestTierEver: 7,
  cookTier: 4,
  ...spec,
});

/** The Knowledge tab's looks: it opens, badges for `polls` looks, then none. */
const knowledgeTab = (polls: number): Recording["steps"] => [
  {
    looks: [
      tabWaitLook("sushi", "bonus"),
      ...Array.from({ length: polls }, () => badgeLook(2)),
      badgeLook(0),
      tabLook("bonus"),
    ],
    input: tabClick(SUSHI_TAB_POINT),
  },
];

describe("the Knowledge tab", () => {
  test("a level pending in the Save: after the park Auto opens the BONUS tab until the badges go, then the SUSHI tab; the summary counts the levels", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(parked),
              fuelBarLook(4),
              firesLook(),
              tabLook("sushi"),
            ],
            input: tabClick(BONUS_TAB_POINT),
          },
          ...knowledgeTab(1),
          { looks: [tabWaitLook("bonus", "sushi"), gloveLook("off")] },
        ],
        // Lv 0 costs 3 EXP, Lv 1 costs 5: Tier 6 takes two levels, Tier 7 one.
        [saveRead(dir, playing({ knowledge: { exp: { 6: 8, 7: 3 } } }))]
      )
    );

    expect(replay.input).toEqual([
      tabClick(BONUS_TAB_POINT),
      tabClick(SUSHI_TAB_POINT),
    ]);
    expect(lines.map((l) => l.msg)).toContain(
      "sushi-auto: Open the Knowledge tab: 3 levels pending on Tiers 6, 7 — banked Knowledge EXP becomes levels only while the BONUS tab is open: Tier 6 +2, Tier 7 +1"
    );
    expect(lines.filter((l) => l.level !== "info")).toEqual([]);
    expect(cycle.summary.result).toBe("done");
    expect(cycle.summary.knowledgeLevels).toEqual([
      { tier: 6, levels: 2 },
      { tier: 7, levels: 1 },
    ]);
    expect(lines.at(-1)!.msg).toContain("Knowledge T6 +2 T7 +1");
  });

  test("the EXP of Auto's own Cook since the Save tips a level (Seared Knowledge: 1 EXP a Creation)", async () => {
    const b0 = ["5 ."];
    const b1 = ["5 4"];
    const { replay, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(b0),
              fuelBarLook(4),
              firesLook(),
            ],
            input: click(COOK_BUTTON),
          },
          {
            looks: [verifyLook(b0, [1], COOK_WAIT_MS, b1), tabLook("sushi")],
            input: tabClick(BONUS_TAB_POINT),
          },
          ...knowledgeTab(0),
          { looks: [tabWaitLook("bonus", "sushi"), gloveLook("off")] },
        ],
        [
          saveRead(
            dir,
            playing({
              rows: b0,
              fuel: 60,
              upgrades: { 43: 1, 6: 3, 13: 1 },
              knowledge: { exp: { 4: 2.5 } },
            })
          ),
        ]
      )
    );

    expect(replay.input).toEqual([
      click(COOK_BUTTON),
      tabClick(BONUS_TAB_POINT),
      tabClick(SUSHI_TAB_POINT),
    ]);
    expect(cycle.summary.knowledgeLevels).toEqual([{ tier: 4, levels: 1 }]);
  });

  test("no level pending: the tab is not opened and the summary has no Knowledge part", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(parked),
              fuelBarLook(4),
              firesLook(),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, playing({ knowledge: { exp: { 6: 2.9 } } }))]
      )
    );

    expect(replay.input).toEqual([]);
    expect(cycle.summary.knowledgeLevels).toEqual([]);
    expect(lines.at(-1)!.msg).not.toContain("Knowledge");
  });

  test("the levels taken are remembered: the next Cycle on the same Save does not open the tab again", async () => {
    const memory = createAutoMemory();
    const save = playing({ knowledge: { exp: { 7: 3 } } });
    await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(parked),
              fuelBarLook(4),
              firesLook(),
              tabLook("sushi"),
            ],
            input: tabClick(BONUS_TAB_POINT),
          },
          ...knowledgeTab(0),
          { looks: [tabWaitLook("bonus", "sushi"), gloveLook("off")] },
        ],
        [saveRead(dir, save)]
      ),
      memory
    );
    const again = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(parked),
              fuelBarLook(4),
              firesLook(),
              gloveLook("off"),
            ],
          },
        ],
        [saveRead(dir, save)]
      ),
      memory
    );

    expect(again.replay.input).toEqual([]);
    expect(again.cycle.summary.knowledgeLevels).toEqual([]);
  });

  test("badges that never go: one warn after the wait, back to the SUSHI tab, no level counted", async () => {
    const { replay, lines, cycle } = await run(
      recording(
        [
          {
            looks: [
              ...readyLooks(),
              boardLook(parked),
              fuelBarLook(4),
              firesLook(),
              tabLook("sushi"),
            ],
            input: tabClick(BONUS_TAB_POINT),
          },
          {
            looks: [
              tabWaitLook("sushi", "bonus"),
              badgeLook(1),
              tabLook("bonus"),
            ],
            input: tabClick(SUSHI_TAB_POINT),
          },
          { looks: [tabWaitLook("bonus", "sushi"), gloveLook("off")] },
        ],
        [saveRead(dir, playing({ knowledge: { exp: { 7: 3 } } }))]
      ),
      createAutoMemory()
    );

    expect(replay.input).toEqual([
      tabClick(BONUS_TAB_POINT),
      tabClick(SUSHI_TAB_POINT),
    ]);
    expect(lines.filter((l) => l.level === "warn").map((l) => l.msg)).toEqual([
      'sushi-auto: Knowledge tab — "LEVEL UP" badges still showed after 10 s; no level counted as taken',
    ]);
    expect(cycle.summary.knowledgeLevels).toEqual([]);
  });
});
