// The Minehead screen outside a game on Frames of #539. They need the published
// backend and are skipped without it.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { opponentHp } from "@/shared/minehead/rules";
import { OPPONENTS } from "@/shared/minehead/tables";
import {
  hasBackend,
  startTestBackend,
  type TestBackend,
} from "../../../game/test-backend";
import { createFrameGame } from "../../_shared/testing/frame-game";
import { isGameStanding } from "./game-screen";
import { isScreenOpen, opponentWithHp, readTabOpponent } from "./opponent-tab";

describe.skipIf(!hasBackend())("the Opponent tab on Frames", () => {
  let backend: TestBackend;
  beforeAll(() => {
    backend = startTestBackend();
  });
  afterAll(() => backend.stop());
  const on = (frame: string) =>
    createFrameGame(backend, join(import.meta.dir, "frames", `${frame}.png`));

  test("shows which Opponent is next", async () => {
    // "your thirteenth opponent" and "your fourteenth opponent"
    expect(await readTabOpponent(on("tab-opponent"))).toBe(12);
    expect(await readTabOpponent(on("tab-opponent-no-tries"))).toBe(13);
  });

  test("shows none on the other tabs and in a game", async () => {
    for (const frame of ["tab-upgrades", "tab-bonuses", "game-new-turn"]) {
      expect(await readTabOpponent(on(frame))).toBeNull();
    }
  });

  test("the screen is open by its X, and no game stands there", async () => {
    for (const frame of [
      "tab-opponent",
      "tab-opponent-no-tries",
      "tab-upgrades",
      "tab-bonuses",
    ]) {
      expect(await isScreenOpen(on(frame))).toBe(true);
      expect(await isGameStanding(on(frame))).toBe(false);
    }
    for (const frame of ["game-new-turn", "game-lost", "game-won"]) {
      expect(await isScreenOpen(on(frame))).toBe(false);
    }
  });
});

describe("an Opponent by its HP", () => {
  test("is told also when the game changed its HP a little", () => {
    OPPONENTS.forEach((_, i) => {
      expect(opponentWithHp(opponentHp(i) * 1.2)).toBe(i);
      expect(opponentWithHp(opponentHp(i) * 0.9)).toBe(i);
    });
    expect(opponentWithHp(opponentHp(31) * 2)).toBeNull();
  });
});
