// The numbers on the tabs, on Frames of #539: those of the 13th Opponent and
// of the Upgrades tab stand 2 px higher than the game has them, the others as
// it does. They need the published backend and are skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { TextRead } from "../../../game/game";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import { readTabOpponent } from "./opponent-tab";
import {
  isStartShown,
  readOpponentTab,
  readTriesLeft,
  readUpgradesTab,
  tabInFront,
} from "./tab-numbers";

describe.skipIf(!hasBackend())("the tabs on Frames", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());
  const on = (frame: string) =>
    createFrameGame(backend, join(import.meta.dir, "frames", `${frame}.png`));

  test("the Opponent tab gives HP, Depth Charges and tries", async () => {
    expect(await readOpponentTab(on("tab-opponent"))).toMatchObject({
      opponent: 12,
      hp: 2_822_824,
      depthCharges: 3,
      triesLeft: 3,
    });
    const fourteenth = { opponent: 13, hp: 10_975_725, depthCharges: 4 };
    for (const [frame, triesLeft] of [
      ["tab-opponent-two-tries", 2],
      ["tab-opponent-one-try", 1],
      ["tab-opponent-no-tries", 0],
    ] as const) {
      const read = await readOpponentTab(on(frame));
      expect(read).toMatchObject({ ...fourteenth, triesLeft });
      expect(read.serverHp).toBeCloseTo(1.01, 3);
    }
  });

  test("the Upgrades tab gives lives, Mine Currency per hour and base damage", async () => {
    expect(await readUpgradesTab(on("tab-upgrades"))).toEqual({
      lives: 5,
      currencyPerHour: 11_541,
      baseDamage: 5870,
    });
  });

  test("nothing reads on another tab or in a game", async () => {
    for (const frame of ["tab-upgrades", "tab-bonuses", "game-new-turn"]) {
      expect(await readOpponentTab(on(frame))).toEqual({
        opponent: null,
        hp: null,
        serverHp: null,
        depthCharges: null,
        triesLeft: null,
      });
    }
    for (const frame of ["tab-opponent", "tab-bonuses", "game-new-turn"]) {
      expect(await readUpgradesTab(on(frame))).toEqual({
        lives: null,
        currencyPerHour: null,
        baseDamage: null,
      });
    }
  });

  test("tells the tab in front, and START only on the Opponent tab", async () => {
    for (const [frame, tab] of [
      ["tab-opponent", "opponents"],
      ["tab-opponent-one-try", "opponents"],
      ["tab-opponent-no-tries", "opponents"],
      ["tab-upgrades", "upgrades"],
      ["tab-bonuses", "bonuses"],
      ["game-new-turn", null],
      ["game-lost", null],
      ["game-won", null],
    ] as const) {
      expect([frame, await tabInFront(on(frame))]).toEqual([frame, tab]);
      expect(await isStartShown(on(frame))).toBe(tab === "opponents");
    }
  });
});

/** A line as the backend answers it, with the places of letters of a width. */
const line = (
  letters: readonly (string | null)[],
  x: number,
  width = 12
): TextRead => ({
  text: letters.map((letter) => letter ?? "?").join(""),
  places: letters.map((text, i) => ({
    x: x + i * (width + 2),
    width,
    text,
    nearest: text ?? "0",
    best: 0,
    nextBest: 9,
  })),
});
const showing = (read: TextRead) => ({ readText: async () => read });

describe("letters that touch", () => {
  test("an HP short of its first digits is not read", async () => {
    // The heart, "2,822,824H" and the rest of "HP"
    const whole = line([null, ..."2,822,824H", null], 272);
    expect(await readTabOpponent(showing(whole))).toBe(12);
    // The same line with "2," as one letter
    const touching = {
      ...whole,
      places: whole.places.flatMap((place, i) =>
        i === 1 ? [{ ...place, width: 26, text: null }] : i === 2 ? [] : [place]
      ),
    };
    expect(await readTabOpponent(showing(touching))).toBeNull();
  });

  test("a base damage short of its first digits is not read", async () => {
    const base = (letters: (string | null)[], x: number) =>
      readUpgradesTab(showing(line(letters, x, 7)));
    expect((await base([..."5,87OBaseDMG"], 377)).baseDamage).toBe(5870);
    expect((await base([null, ..."87OBaseDMG"], 377)).baseDamage).toBeNull();
    expect((await base([..."87OBaseDMG"], 388)).baseDamage).toBeNull();
    expect((await base([..."5,8", null, ..."BaseDMG"], 377)).baseDamage).toBe(
      null
    );
  });

  test("a shortened number has a point, which reads as a comma", async () => {
    const read = await readUpgradesTab(showing(line([..."1,23B/hr"], 249, 7)));
    expect(read.currencyPerHour).toBe(1.23e9);
  });

  test("tries with a letter that does not read are not known", async () => {
    expect(await readTriesLeft(showing(line(["3"], 208)))).toBe(3);
    expect(await readTriesLeft(showing(line([null, "3"], 201)))).toBeNull();
  });
});
