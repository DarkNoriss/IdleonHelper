// The past Research Cycles for the page (#420), over all sessions.
import { afterAll, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CYCLES_SHOWN,
  type ResearchCycleSummary,
} from "@/shared/research/cycle-summary";
import { KNOWN } from "@/shared/research/testing/known-account";
import { createSessionStore } from "../../_shared/session-store";
import {
  KEPT_CYCLE_SESSIONS,
  pastCycles,
  pastInvestments,
} from "./past-cycles";

const root = mkdtempSync(join(tmpdir(), "research-cycles-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const cycle = (start: number): ResearchCycleSummary => ({
  start,
  end: start + 1,
  rollsUsed: 0,
  found: [],
  bought: [],
  lensesMoved: 0,
  shapesMoved: 0,
  rateBefore: null,
  rateAfter: null,
  ended: "done",
  why: null,
  saved: { character: 0, clock: null, account: KNOWN },
  shapes: [],
  rollsLeft: null,
  multiplier: null,
  outside: null,
  paid: null,
  isLocked: null,
  investment: null,
});

it("are the last ones of all sessions, newest first, without the Save", () => {
  const store = createSessionStore<ResearchCycleSummary>({
    dir: join(root, "a"),
    keep: KEPT_CYCLE_SESSIONS,
  });
  // As many starts of the app as are kept, some with more than one Cycle.
  let at = 0;
  for (let session = 0; session < CYCLES_SHOWN + 2; session++) {
    for (let i = 0; i <= session % 2; i++) {
      store.append(`s${session}`, cycle((at += 10)));
    }
  }
  const cycles = pastCycles(store);
  expect(cycles.map(({ start }) => start)).toEqual(
    Array.from({ length: CYCLES_SHOWN }, (_, i) => at - 10 * i)
  );
  expect(cycles[0]).not.toHaveProperty("saved");
});

it("give the investment of each character's last one", () => {
  const store = createSessionStore<ResearchCycleSummary>({
    dir: join(root, "b"),
    keep: KEPT_CYCLE_SESSIONS,
  });
  const of = (
    start: number,
    character: number,
    investment: ResearchCycleSummary["investment"]
  ) => ({
    ...cycle(start),
    saved: { character, clock: null, account: KNOWN },
    investment,
  });
  const [first, second] = [
    { since: 1, perHour: 10 },
    { since: 2, perHour: 20 },
  ];
  store.append("one", of(10, 1, null));
  store.append("one", of(20, 1, first!));
  store.append("one", of(30, 3, second!));
  store.append("two", of(40, 3, null));
  store.append("two", of(50, 2, second!));
  expect([...pastInvestments(store)]).toEqual([
    [2, second!],
    [3, null],
    [1, first!],
  ]);
});
