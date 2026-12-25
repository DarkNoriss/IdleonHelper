// The past Minehead Cycles for the page (#572), over all Minehead sessions.
import { afterAll, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MINEHEAD_CYCLES_SHOWN,
  type MineheadCycleSummary,
} from "@/shared/minehead/cycle-summary";
import { playedCycle } from "@/shared/minehead/testing/played-cycle";
import { createSessionStore } from "../../_shared/session-store";
import { KEPT_MINEHEAD_SESSIONS, pastMineheadCycles } from "./past-cycles";

const root = mkdtempSync(join(tmpdir(), "minehead-cycles-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

it("are the last ones of all sessions, newest first, with their session", () => {
  const store = createSessionStore<MineheadCycleSummary>({
    dir: join(root, "a"),
    keep: KEPT_MINEHEAD_SESSIONS,
  });
  // As many starts of the app as are shown, some with more than one Cycle
  let at = 0;
  for (let session = 0; session < MINEHEAD_CYCLES_SHOWN + 2; session++) {
    for (let i = 0; i <= session % 2; i++) {
      store.append(`s${session}`, playedCycle((at += 10)));
    }
  }
  const cycles = pastMineheadCycles(store);
  expect(cycles.map(({ start }) => start)).toEqual(
    Array.from({ length: MINEHEAD_CYCLES_SHOWN }, (_, i) => at - 10 * i)
  );
  expect(cycles[0]!.sessionId).toBe(`s${MINEHEAD_CYCLES_SHOWN + 1}`);
});

it("keep of a game what the page shows, and of a Turn no single move", () => {
  const store = createSessionStore<MineheadCycleSummary>({
    dir: join(root, "b"),
  });
  store.append("one", playedCycle(10));
  const [game] = pastMineheadCycles(store)[0]!.games;
  expect(game).toMatchObject({ opponent: 12, chance: 0.25, result: "lost" });
  expect(game).not.toHaveProperty("kit");
  expect(game!.turns).toEqual([
    {
      attackAfter: 4,
      tiles: 2,
      end: "attack",
      hit: { shown: 5000, worked: 5000.4 },
      hp: 95_000,
      lives: 5,
    },
    {
      attackAfter: 3,
      tiles: 1,
      end: "life",
      hit: null,
      hp: 95_000,
      lives: 4,
    },
  ]);
});
