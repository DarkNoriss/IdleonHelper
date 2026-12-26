// What Runs did since the Save, put over what the rows said (#674, ADR 0092),
// with made-up entries.
import { describe, expect, test } from "bun:test";
import { TRUSTED_MS } from "../../shared/construction/due";
import { SAVE_TRAVEL_MS } from "../../shared/save-lag";
import type { WorkEnd } from "../scripts/define-script";
import { composeEntry, type EndedRun, type Seen } from "./compose";
import { type DuePart, type DueRow, type DueTime, summaryLine } from "./entry";

const MINUTE = 60_000;
const SAVED = 1_800_000_000_000;
const NOW = SAVED + MINUTE;
const SCRIPT = "world3.construction.construction";

const row = (kind: "short" | "step" = "short"): DueRow => ({
  id: "made-up",
  name: "Made up",
  script: { id: SCRIPT, jobs: "all" },
  due: () => null,
  spends: "nothing",
  startsOn: false,
  page: "dashboard",
  summary: summaryLine("Made up", "done"),
  ...(kind === "short" ? { kind, step: null } : { kind }),
});
const part = (given: Partial<DuePart> = {}): DuePart => ({
  label: "Flags",
  does: ["flags"],
  state: "due",
  why: "a Flag is full",
  ...given,
});
const run = (given: Partial<EndedRun> = {}): EndedRun => ({
  scriptId: SCRIPT,
  mode: null,
  jobs: null,
  work: { kind: "done" },
  at: NOW - 1000,
  ...given,
});
const compose = (
  parts: DuePart[],
  {
    ends = [],
    next = [],
    kind,
    lacksPlan = null,
    ...seen
  }: Partial<Seen> & {
    ends?: EndedRun[];
    next?: DueTime[];
    kind?: "short" | "step";
    lacksPlan?: string | null;
  } = {}
) =>
  composeEntry(
    row(kind),
    { id: "made-up", told: { parts, next }, error: null, lacksPlan },
    {
      receivedAt: SAVED,
      builtAt: SAVED,
      askedAt: SAVED,
      now: NOW,
      ends,
      ...seen,
    }
  );
const stateOf = (...args: Parameters<typeof compose>) =>
  compose(...args).entry.state;

describe("what a Run did", () => {
  test("is gone at once, and stays gone for a Save from before its end", () => {
    const ends = [run()];
    expect(stateOf([part()])).toBe("due");
    expect(stateOf([part()], { ends })).toBe("not due");
    // Asked anew after the Run, by the same Save.
    expect(stateOf([part()], { ends, askedAt: NOW })).toBe("not due");
    // One that came during the Save's travel may be from before the end.
    const { at } = ends[0]!;
    const builtAt = at + SAVE_TRAVEL_MS;
    expect(stateOf([part()], { ends, askedAt: NOW, builtAt })).toBe("not due");
    expect(
      stateOf([part()], { ends, askedAt: NOW, builtAt: builtAt + 1 })
    ).toBe("due");
  });

  test("counts for the jobs it was asked for only", () => {
    const parts = [part()];
    expect(stateOf(parts, { ends: [run({ jobs: ["flags"] })] })).toBe(
      "not due"
    );
    expect(stateOf(parts, { ends: [run({ jobs: ["buildings"] })] })).toBe(
      "due"
    );
    expect(stateOf(parts, { ends: [run({ scriptId: "other" })] })).toBe("due");
  });

  test("leaves open what it did only a part of", () => {
    const collect = part({ does: ["collect"], partlyBy: ["jewelCogs"] });
    expect(stateOf([collect], { ends: [run({ jobs: ["jewelCogs"] })] })).toBe(
      "not known"
    );
  });

  describe("a Cog hunt", () => {
    const hunt = (given: Partial<EndedRun> = {}) => [
      run({ mode: "hunt", ...given }),
    ];
    const jobs = ["trash", "board", "collect"];

    test.each(jobs)("that ended covers %s, as an Auto's Run does", (job) => {
      const one = part({ does: [job] });
      expect(stateOf([one], { ends: hunt() })).toBe("not due");
      expect(stateOf([one], { ends: hunt(), askedAt: NOW })).toBe("not due");
    });

    test("leaves Buildings and Flags as they were", () => {
      for (const job of ["buildings", "flags"]) {
        expect(stateOf([part({ does: [job] })], { ends: hunt() })).toBe("due");
      }
    });

    test("covers the Jewel Cogs only when it collected", () => {
      const jewels = [part({ does: ["jewelCogs", "collect"] })];
      expect(stateOf(jewels, { ends: hunt() })).toBe("not due");
      const only = hunt({ jobs: ["trash", "board"] });
      expect(stateOf(jewels, { ends: only })).toBe("due");
    });

    test("that did nothing covers nothing", () => {
      const work: WorkEnd = { kind: "nothingDue", why: "its switch is off" };
      const ends = hunt({ jobs: [], work });
      for (const job of jobs) {
        expect(stateOf([part({ does: [job] })], { ends })).toBe("due");
      }
    });

    test("that was stopped, failed or goes on leaves its jobs open", () => {
      const works: (WorkEnd | null)[] = [
        null,
        { kind: "failed", why: "x", mayTryAgain: false },
        { kind: "moreToday", why: "x" },
      ];
      for (const work of works) {
        const ends = hunt({ work });
        expect(stateOf([part({ does: ["trash"] })], { ends })).toBe(
          "not known"
        );
      }
    });
  });

  const unsure: [string, Partial<EndedRun>][] = [
    ["failed", { work: { kind: "failed", why: "x", mayTryAgain: true } }],
    ["was stopped", { work: null }],
    ["was the player's, in one mode", { mode: "flags", work: null }],
  ];
  test.each(unsure)("is not known when the Run %s", (_, given) => {
    expect(stateOf([part()], { ends: [run(given)] })).toBe("not known");
    // It made nothing due that was not.
    expect(stateOf([part({ state: "not due" })], { ends: [run(given)] })).toBe(
      "not due"
    );
  });

  test("is not known when no newer Save comes for long: the daily reset may have passed, or something filled", () => {
    const ends = [run({ at: NOW })];
    const now = NOW + TRUSTED_MS;
    expect(compose([part()], { ends }).changesAt).toBe(now + 1);
    expect(stateOf([part()], { ends, now })).toBe("not due");
    expect(stateOf([part()], { ends, now: now + 1 })).toBe("not known");
  });

  test("goes by the last Run", () => {
    const stopped = run({ work: null, at: NOW - 5000 });
    expect(stateOf([part()], { ends: [stopped, run()] })).toBe("not due");
  });

  test("does not hide what a Script remembers, asked after the Run", () => {
    const game = part({ fromMemory: true });
    const ends = [run()];
    expect(stateOf([game], { ends })).toBe("not due");
    expect(stateOf([game], { ends, askedAt: NOW })).toBe("due");
  });

  const more: WorkEnd = { kind: "moreToday", why: "two rounds are left" };
  test("leaves a Daily step due when its Auto says there is more today", () => {
    const ends = [run({ work: more })];
    const quiet = [part({ state: "not due" })];
    expect(compose(quiet, { ends, kind: "step" }).entry).toMatchObject({
      state: "due",
      why: ["two rounds are left"],
    });
    expect(stateOf(quiet, { ends, kind: "short" })).toBe("not due");
    expect(
      stateOf(quiet, {
        ends: [run({ work: more, jobs: ["flags"] })],
        kind: "step",
      })
    ).toBe("not due");
  });
});

describe("the words", () => {
  test("are those of the parts that make the state, each with its name", () => {
    const parts = [
      part({ label: "Flags", why: "one is full" }),
      part({ label: "Buildings", why: "two are full" }),
      part({ label: "Cog board", state: "not known", why: "no plan" }),
    ];
    expect(compose(parts).entry.why).toEqual([
      "Flags: one is full",
      "Buildings: two are full",
    ]);
  });

  test("leave out what the player does, unless that is all", () => {
    const off = part({ state: "not due", why: "you do this", isOff: true });
    const quiet = part({ label: "B", state: "not due", why: "still filling" });
    expect(compose([off, quiet]).entry.why).toEqual(["still filling"]);
    expect(compose([off, off]).entry.why).toEqual(["you do this"]);
  });
});

describe("a time to come", () => {
  const byRate: DueTime = {
    at: SAVED + 3 * 60 * MINUTE,
    what: "a Building is full",
    atMost: true,
    byRate: true,
  };
  const reset = { ...byRate, at: SAVED + 5 * 60 * MINUTE, byRate: false };
  const quiet = [part({ state: "not due" })];

  test("is the soonest one, and wakes the list", () => {
    const { entry, changesAt } = compose(quiet, { next: [reset, byRate] });
    expect(entry.next).toEqual({
      at: byRate.at,
      what: byRate.what,
      atMost: true,
    });
    // Before that the Save's rates stop being trusted.
    expect(changesAt).toBe(SAVED + TRUSTED_MS + 1);
    expect(compose(quiet, { next: [reset] }).changesAt).toBe(reset.at);
  });

  test("by the Save's rates counts only while those are trusted", () => {
    const now = SAVED + TRUSTED_MS;
    expect(compose(quiet, { next: [byRate], now }).entry.next).not.toBe(
      "unknown"
    );
    const old = compose(quiet, { next: [byRate, reset], now: now + 1 });
    expect(old.entry.next).toBe("unknown");
    expect(old.changesAt).toBe(byRate.at);
    // The reset comes whatever the rates are.
    expect(
      compose(quiet, { next: [reset], now: now + 1 }).entry.next
    ).toMatchObject({ at: reset.at });
  });

  test("is left out while the entry is due", () => {
    expect(compose([part()], { next: [byRate] }).entry.next).toBeNull();
  });
});

test("not due for the day is not known once the day is over", () => {
  const until = NOW + MINUTE;
  const today = part({ state: "not due", until });
  expect(compose([today])).toMatchObject({
    entry: { state: "not due" },
    changesAt: until,
  });
  expect(stateOf([today], { now: until })).toBe("not known");
});

test("a plan is wanted only when it can change the state", () => {
  const waiting = part({ state: "not known", waitsForPlan: true });
  const lacksPlan = "key";
  expect(compose([waiting], { lacksPlan }).wantsPlan).toBe("key");
  expect(compose([waiting, part()], { lacksPlan }).wantsPlan).toBeNull();
  expect(compose([waiting], { lacksPlan, ends: [run()] }).wantsPlan).toBeNull();
});

test("an entry the Save says nothing of is not known, with the reason", () => {
  const seen = {
    receivedAt: SAVED,
    builtAt: SAVED,
    askedAt: SAVED,
    now: NOW,
    ends: [],
  };
  const raw = { id: "made-up", told: null, lacksPlan: null };
  expect(
    composeEntry(row(), { ...raw, error: null }, seen).entry
  ).toMatchObject({ state: "not known", why: ["the Save says nothing of it"] });
  expect(
    composeEntry(row(), { ...raw, error: "bad" }, seen).entry.why[0]
  ).toContain("bad");
});

test("says whether it is a Run or the Save that something is not due by", () => {
  const byRun = compose([part()], { ends: [run()] }).entry;
  expect(byRun).toMatchObject({ state: "not due", isByRun: true });
  const bySave = compose([part({ state: "not due" })], { ends: [run()] }).entry;
  expect(bySave).toMatchObject({ state: "not due", isByRun: false });
});
