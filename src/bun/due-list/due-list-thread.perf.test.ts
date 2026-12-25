// The Due list's work off the Bun main thread (ADR 0014), timed with a Save of
// real size. A wall-clock bound, so `bun run test:perf` runs it, not the gate
// (ADR 0043).
import { afterAll, expect, test } from "bun:test";
import { longestHold, steadyHold } from "../../shared/testing/steady-hold";
import { createCancellationToken } from "../utils/cancellation-token";
import { composeEntry } from "./compose";
import { createDueListThread } from "./due-list-thread";
import { DUE_TABLE } from "./table";
import { listRequest, RECEIVED, saveText } from "./testing/facts";
import { workOutDueList } from "./work-out";

/** ADR 0014: the most the Bun main thread computes in one go. */
const BUDGET_MS = 50;

/** The Sample Save, padded to 5 MB: a real Save holds far more. */
const text = saveText({ Padding: Array(1_000_000).fill(1234) });
const thread = createDueListThread({
  workerPath: new URL("../workers/due-list.worker.ts", import.meta.url),
  log: () => {},
});
afterAll(() => thread.dispose());

const heldFor = (what: string, work: () => Promise<unknown>) =>
  steadyHold(what, BUDGET_MS, () => longestHold(work, 1));

test("the main thread keeps answering while the list is worked out", async () => {
  expect(
    await heldFor("the Due list", () =>
      thread.answer(listRequest({ text }), createCancellationToken())
    )
  ).toBeLessThan(BUDGET_MS);
}, 60_000);

test("so it does while the Cog board is planned for it", async () => {
  const { plans: _, ...facts } = listRequest({ text });
  expect(
    await heldFor("the plan for Construction's step", () =>
      thread.answer(
        { ...facts, ask: "plan", entryId: "construction" },
        createCancellationToken()
      )
    )
  ).toBeLessThan(BUDGET_MS);
}, 120_000);

test("what the main thread does itself at the end of a Run is short", () => {
  const raw = workOutDueList(listRequest());
  const seen = {
    receivedAt: RECEIVED,
    builtAt: RECEIVED,
    askedAt: RECEIVED,
    now: RECEIVED,
    ends: [],
  };
  const started = performance.now();
  DUE_TABLE.forEach((row, i) => composeEntry(row, raw[i]!, seen));
  expect(performance.now() - started).toBeLessThan(BUDGET_MS);
});
