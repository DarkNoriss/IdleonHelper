// The Spice Script on Recordings (ADR 0120): the one use it is asked for, how it
// is confirmed, and that no other Shaker, buy, Cook or drag goes with it.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
import { SUSHI_CLICK_OPTIONS } from "./sushi-station-constants";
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
  test.each(["salt", "pepper"] as const)(
    "%s on a Board with an empty Slot: it waits, and the Run ends well",
    async (kind) => {
      const rows = ["46 . 5"];
      const got = await run(kind, [{ looks: open(COUNTS, rows) }], {
        ...SAVE,
        rows,
      });
      expect(got).toMatchObject({ used: false, input: [], sent: [] });
      expect(got.lines.join("\n")).toContain("waits for a full Board");
    }
  );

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
