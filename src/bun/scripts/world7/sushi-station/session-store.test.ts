// Auto sessions on disk (#250): one JSONL file per Auto Queue item, one
// Cycle summary per line, the last few sessions kept.

import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CycleSummary } from "@/shared/sushi/cycle-summary";
import { createSessionStore } from "./session-store";

const root = mkdtempSync(join(tmpdir(), "sushi-sessions-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

let dirs = 0;
const freshDir = (): string => join(root, `s${dirs++}`);

const cycle = (start: number, end = start + 1000): CycleSummary => ({
  start,
  end,
  result: "done",
  progressBefore: 1,
  progressAfter: 2,
  highestTier: 5,
  newTiers: [],
  bestComboBefore: 0,
  bestComboAfter: 0,
  cycleCombo: null,
  bucks: 0,
  bucksPerHour: 0,
  fuel: 3,
  bottleneck: "fuel",
  cooks: 1,
  merges: 0,
  windLifts: 0,
  saltLifts: 0,
  creations: [{ tier: 4, count: 1 }],
  upgradesBought: [],
  fireChanges: [],
  slotMoves: { done: 0, deferred: 0 },
  shakersUsed: [],
  unreadable: [],
  knowledgeLevels: [],
  recordHold: null,
  nextCycleAt: end + 60_000,
  nextCycleWhy: "60 min at most",
});

describe("the session store", () => {
  test("the session file grows one line per Cycle, and reads back in order", () => {
    const dir = freshDir();
    const store = createSessionStore({ dir });

    store.append("item-a", cycle(1000));
    store.append("item-a", cycle(5000));

    const lines = readFileSync(join(dir, "item-a.jsonl"), "utf8")
      .split("\n")
      .filter((l) => l !== "");
    expect(lines).toHaveLength(2);
    expect(store.read("item-a")).toEqual([cycle(1000), cycle(5000)]);
  });

  test("lists sessions newest first with their span and Cycle count", () => {
    const store = createSessionStore({ dir: freshDir() });

    store.append("old", cycle(1000));
    store.append("new", cycle(3000));
    store.append("old", cycle(2000));
    store.append("new", cycle(9000, 9500));

    expect(store.list()).toEqual([
      { id: "new", start: 3000, end: 9500, cycles: 2 },
      { id: "old", start: 1000, end: 3000, cycles: 2 },
    ]);
  });

  test("retention drops the oldest session past the limit", () => {
    const store = createSessionStore({ dir: freshDir(), keep: 2 });

    store.append("first", cycle(1000));
    store.append("second", cycle(2000));
    store.append("first", cycle(4000));
    store.append("third", cycle(5000));

    expect(store.list().map((s) => s.id)).toEqual(["third", "first"]);
    expect(store.read("second")).toEqual([]);
  });

  test("tells each new Cycle summary as it lands", () => {
    const added: { sessionId: string; start: number }[] = [];
    const store = createSessionStore({
      dir: freshDir(),
      onAdded: ({ sessionId, summary }) =>
        added.push({ sessionId, start: summary.start }),
    });

    store.append("item-a", cycle(1000));

    expect(added).toEqual([{ sessionId: "item-a", start: 1000 }]);
  });

  test("an unknown session reads empty; an id that is not a file name is refused", () => {
    const store = createSessionStore({ dir: freshDir() });

    expect(store.read("none")).toEqual([]);
    expect(store.list()).toEqual([]);
    expect(() => store.append("../x", cycle(1))).toThrow();
    expect(store.read("../x")).toEqual([]);
  });

  test("recent: every Cycle of the sessions that ran since a time, any session (the Knowledge rate's, #253)", () => {
    const store = createSessionStore({ dir: freshDir() });
    store.append("old", cycle(1000));
    store.append("long", cycle(2000));
    store.append("long", cycle(9000));
    store.append("new", cycle(8000));

    const recent = store.recent(8500);
    // "long" ran past 8500, so its older Cycle comes too; "old" ended before.
    expect(recent.map((c) => c.start).sort((a, b) => a - b)).toEqual([
      2000, 8000, 9000,
    ]);
  });
});
