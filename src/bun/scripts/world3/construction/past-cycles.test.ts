import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type ConstructionCycleSummary,
  CYCLES_SHOWN,
  newestSessions,
} from "@/shared/construction/cycle-summary";
import { sampleCycle } from "@/shared/construction/testing/cycle";
import { createSessionStore } from "../../_shared/session-store";
import { KEPT_CYCLE_SESSIONS, pastSessions } from "./past-cycles";

const root = mkdtempSync(join(tmpdir(), "construction-cycles-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

test("the last Construction Cycles by session, both newest first", () => {
  const store = createSessionStore<ConstructionCycleSummary>({
    dir: join(root, "a"),
    keep: KEPT_CYCLE_SESSIONS,
  });
  let at = 0;
  for (let session = 0; session < CYCLES_SHOWN; session++) {
    for (let i = 0; i < 4; i++) {
      store.append(`s${session}`, sampleCycle((at += 100_000)));
    }
  }
  const sessions = pastSessions(store);
  expect(sessions[0]!.sessionId).toBe(`s${CYCLES_SHOWN - 1}`);
  expect(
    sessions.flatMap(({ cycles }) => cycles.map(({ start }) => start))
  ).toEqual(Array.from({ length: CYCLES_SHOWN }, (_, i) => at - 100_000 * i));
});

test("one that lands while the list is read is in it once", () => {
  const cycle = sampleCycle(5);
  const added = { sessionId: "a", cycles: [cycle] };
  const kept = { sessionId: "a", cycles: [cycle, sampleCycle(3)] };
  expect(newestSessions([added, kept])).toEqual([kept]);
});
