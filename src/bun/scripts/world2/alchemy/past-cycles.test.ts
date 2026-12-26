import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type AlchemyCycleSummary,
  CYCLES_SHOWN,
  newestSessions,
} from "../../../../shared/alchemy/cycle-summary";
import { sampleCycle } from "../../../../shared/alchemy/testing/cycle";
import { createSessionStore } from "../../_shared/session-store";
import { pastSessions } from "./past-cycles";

const root = mkdtempSync(join(tmpdir(), "alchemy-cycles-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

test("the last Alchemy Cycles by session, both newest first", () => {
  const store = createSessionStore<AlchemyCycleSummary>({
    dir: join(root, "a"),
  });
  let at = 0;
  for (let session = 0; session < 12; session++) {
    for (let i = 0; i < 4; i++) {
      store.append(`s${session}`, sampleCycle((at += 100_000)));
    }
  }
  const sessions = pastSessions(store);
  expect(sessions[0]!.sessionId).toBe("s11");
  expect(
    sessions.flatMap(({ cycles }) => cycles.map(({ start }) => start))
  ).toEqual(Array.from({ length: CYCLES_SHOWN }, (_, i) => at - 100_000 * i));
});

test("one that lands while the list is read is in it once", () => {
  const cycle = sampleCycle(5);
  const kept = { sessionId: "a", cycles: [cycle, sampleCycle(3)] };
  expect(newestSessions([{ sessionId: "a", cycles: [cycle] }, kept])).toEqual([
    kept,
  ]);
});
