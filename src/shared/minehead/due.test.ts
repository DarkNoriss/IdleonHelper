// What is due in Minehead, why, and when Minehead Auto runs next (#571), by the
// tables of #546.
import { describe, expect, it } from "bun:test";
import { parseMinehead } from "@/parsers/minehead";
import { parseWhereabouts } from "@/parsers/whereabouts";
import sampleSave from "../../../docs/game-data/sample-save.json";
import {
  backOffWait,
  createBackOffState,
} from "../../bun/scripts/_shared/back-off";
import {
  type DueInput,
  type DueSave,
  decideDue,
  dueSaveOf,
  FAILED_WAIT,
  FROZEN_WAIT,
  nextResetAt,
  nextRun,
  type Remembered,
  type RunEnd,
  unreadAfter,
} from "./due";
import { dueLine, dueWords } from "./due-words";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = 1_800_000_000_000;
/** The game's clock is hours behind ours. */
const CLOCK = NOW - 7 * HOUR;

const SAVE: DueSave = {
  open: true,
  allBeaten: false,
  triesLeft: 3,
  clock: CLOCK,
  reset: CLOCK + 5 * HOUR,
  receivedAt: NOW,
  staysPut: null,
};
const NOTHING: Remembered = {
  unfinished: null,
  triesSeen: null,
  unread: null,
  buyingStoppedAt: null,
};
const PLAN = { buys: [1, 2], savingFor: null };
const NO_PLAY = { play: false, buy: true };
const game = (byApp: boolean) => ({
  hp: 1000,
  lives: 2,
  turn: 1,
  seenAt: NOW,
  byApp,
});
const seen = (left: number) => ({ left, seenAt: NOW, saveClock: null });

type Given = Partial<Omit<DueInput, "save" | "remembered">> & {
  save?: Partial<DueSave>;
  remembered?: Partial<Remembered>;
};
const inputOf = ({ save, remembered, ...rest }: Given): DueInput => ({
  plan: PLAN,
  now: NOW,
  ...rest,
  save: { ...SAVE, ...save },
  remembered: { ...NOTHING, ...remembered },
});
const decide = (given: Given = {}) => decideDue(inputOf(given));

describe("what is due", () => {
  it("is playing while a daily try is left, and buying before it", () => {
    expect(decide()).toEqual({
      finish: { due: false, why: { kind: "noGame" } },
      buy: { due: true, why: { kind: "buys", count: 2, before: "tries" } },
      play: { due: true, why: { kind: "tries", count: 3 } },
    });
  });

  it("is not buying alone while playing is on", () => {
    const { play, buy } = decide({ save: { triesLeft: 0 } });
    expect(play.why).toEqual({ kind: "noTry" });
    expect(buy).toEqual({ due: false, why: { kind: "waitsForTries" } });
    expect(dueWords(buy).why).toContain("waits for the next daily tries");
  });

  it("counts the tries seen on the screen before those of the Save", () => {
    expect(decide({ remembered: { triesSeen: seen(0) } }).play.why).toEqual({
      kind: "noTry",
    });
    expect(
      decide({ save: { triesLeft: 0 }, remembered: { triesSeen: seen(1) } })
        .play.why
    ).toEqual({ kind: "tries", count: 1 });
  });

  it("is an unfinished game, whoever began it, while playing is on", () => {
    for (const byApp of [true, false]) {
      const remembered = { unfinished: game(byApp) };
      expect(decide({ remembered }).finish.due).toBe(true);
      expect(
        decide({ remembered, save: { triesLeft: 0, staysPut: "in-form" } })
          .finish.due
      ).toBe(true);
    }
  });

  it("is only a game the app began with playing off", () => {
    const own = decide({
      switches: NO_PLAY,
      remembered: { unfinished: game(true) },
    });
    expect(own.finish.due).toBe(true);
    expect(own.buy.due).toBe(true);
    const other = decide({
      switches: NO_PLAY,
      remembered: { unfinished: game(false) },
    });
    expect(other.finish).toEqual({ due: false, why: { kind: "playersGame" } });
    expect(other.buy).toEqual(other.finish);
    expect(other.play.why).toEqual({ kind: "off" });
  });

  it("is buying once a day after the reset with playing off", () => {
    const noTry = { triesLeft: 0 };
    const buy = (remembered = {}, save = {}, now = NOW) =>
      decide({
        switches: NO_PLAY,
        save: { ...noTry, ...save },
        remembered,
        now,
      }).buy;
    expect(buy()).toEqual({
      due: true,
      why: { kind: "buys", count: 2, before: null },
    });
    const boughtOn = { at: NOW, reset: SAVE.reset };
    expect(buy({ boughtOn }).why).toEqual({ kind: "boughtToday" });
    // The reset counts once a Save from after it is there
    expect(buy({ boughtOn }, {}, NOW + 6 * HOUR).due).toBe(false);
    expect(buy({ boughtOn }, { clock: SAVE.reset }).due).toBe(true);
    const unknown = { at: NOW, reset: null };
    expect(buy({ boughtOn: unknown }, {}, NOW + 23 * HOUR).due).toBe(false);
    expect(buy({ boughtOn: unknown }, {}, NOW + 24 * HOUR).due).toBe(true);
  });

  it("is no buying without something the currency pays now", () => {
    for (const [savingFor, kind] of [
      [null, "nothingToBuy"],
      [{}, "savingUp"],
    ] as const) {
      for (const switches of [NO_PLAY, { play: true, buy: true }]) {
        const { buy } = decide({ switches, plan: { buys: [], savingFor } });
        expect(buy).toEqual({ due: false, why: { kind } });
      }
    }
  });

  it("is not known while the plan is, but the tries can be played", () => {
    expect(decide({ plan: "pending" })).toMatchObject({
      buy: { due: null, why: { kind: "planning" } },
      play: { due: true },
    });
    expect(decide({ plan: "failed" }).buy.why).toEqual({ kind: "noPlan" });
  });

  it("is nothing that is switched off", () => {
    const { play, buy } = decide({ switches: { play: false, buy: false } });
    expect([play.why, buy.why]).toEqual([{ kind: "off" }, { kind: "off" }]);
  });
});

describe("why nothing happens", () => {
  it.each([
    [{ open: false }, false, "Minehead is not open yet"],
    [{ allBeaten: true }, false, "all 32 Opponents are beaten"],
    [{ staysPut: "teleport-bane" }, false, "kills it when it teleports"],
    [{ staysPut: "in-form" }, false, "Tempest or Arcanist form"],
    [{ staysPut: "world-closed" }, false, "World 7 is not open"],
    [{ open: null }, null, "whether Minehead is open"],
    [{ allBeaten: null }, null, "how many Opponents"],
    [{ staysPut: "unknown" }, null, "where the active character is"],
  ] as const)("says it of both jobs: %p", (save, due, words) => {
    const { play, buy } = decide({ save });
    for (const verdict of [play, buy]) {
      expect(verdict.due).toBe(due);
      expect(dueWords(verdict).why).toContain(words);
    }
  });

  it("says when the tries are not known, or are of the day before", () => {
    expect(decide({ save: { triesLeft: null } }).play).toEqual({
      due: null,
      why: { kind: "triesUnknown" },
    });
    const old = { triesLeft: 0, receivedAt: NOW - 5 * HOUR };
    expect(decide({ save: old }).play.why).toEqual({ kind: "oldTries" });
  });

  it("tells the tries of the day before from those played today", () => {
    const reset = SAVE.reset! - CLOCK + NOW;
    const why = (seenAt: number, save = {}, now = NOW) =>
      decide({
        save,
        now,
        remembered: { triesSeen: { ...seen(0), seenAt } },
      }).play.why.kind;
    // The Save is still from before the reset
    expect(why(reset - MINUTE, {}, reset + MINUTE)).toBe("oldTries");
    expect(why(reset + MINUTE, {}, reset + 2 * MINUTE)).toBe("noTry");
    // It is from after it, and came too soon to count
    const newDay = { reset: CLOCK + 24 * HOUR - MINUTE };
    expect(why(NOW - 2 * MINUTE, newDay)).toBe("oldTries");
    expect(why(NOW - 0.5 * MINUTE, newDay)).toBe("noTry");
  });

  it("does not know about buying while the tries are not known", () => {
    expect(decide({ save: { triesLeft: null } }).buy.why).toEqual({
      kind: "triesUnknown",
    });
  });

  it("says that buying is stopped, and plays all the same", () => {
    const { play, buy } = decide({ remembered: { buyingStoppedAt: 0 } });
    expect(play.due).toBe(true);
    expect(dueWords(buy)).toEqual({
      state: "not due",
      why: "buying is stopped, because the Hits of a game did not fit the rules",
    });
  });

  it("plays no more that day after 3 Runs in a row without the same number", () => {
    const day = { at: NOW, reset: SAVE.reset };
    const two = unreadAfter(unreadAfter(null, ["HP"], day), ["HP"], day);
    expect(decide({ remembered: { unread: two } }).play.due).toBe(true);
    const other = unreadAfter(two, ["lives"], day);
    expect(other.runs).toEqual({ lives: 1 });
    const unread = unreadAfter(two, ["HP", "lives"], day);
    const { play, buy } = decide({ remembered: { unread } });
    expect(play.why).toEqual({ kind: "unread", numbers: ["HP"] });
    expect(dueWords(play).why).toContain("Play today's tries by hand");
    expect(buy.why).toEqual({ kind: "waitsForTries" });
    const nextDay = { clock: SAVE.reset };
    expect(decide({ remembered: { unread }, save: nextDay }).play.due).toBe(
      true
    );
  });
});

describe("the one line", () => {
  it("names all that is due in its order", () => {
    expect(dueLine(decide({ remembered: { unfinished: game(false) } }))).toBe(
      "Due now: finish the unfinished game, then buy 2 levels, then play 3 daily tries"
    );
  });

  it("has the reason when nothing is due or known", () => {
    expect(dueLine(decide({ save: { triesLeft: 0 } }))).toBe(
      "Nothing is due now: no daily try is left before the daily reset"
    );
    expect(dueLine(decide({ save: { triesLeft: null } }))).toStartWith(
      "What is due is not known: the Save"
    );
    expect(
      dueLine(decide({ switches: NO_PLAY, plan: { ...PLAN, buys: [] } }))
    ).toBe("Nothing is due now: the plan names nothing to buy");
  });
});

describe("the Save", () => {
  it("gives what the decision needs", () => {
    const minehead = parseMinehead(sampleSave)!;
    const due = dueSaveOf(minehead, parseWhereabouts(sampleSave), NOW);
    expect(due).toMatchObject({ open: true, allBeaten: false, triesLeft: 3 });
    expect(due.staysPut).toBeNull();
    expect(due.reset! - due.clock!).toBeCloseTo(8_886_151, -1);
    expect(dueSaveOf(minehead, null, NOW).staysPut).toBe("unknown");
  });

  it("says why a character stays where it is, unless it stands in the town", () => {
    const minehead = parseMinehead(sampleSave)!;
    const there = parseWhereabouts(sampleSave)!;
    const staysPut = (more: Partial<typeof there>) =>
      dueSaveOf(minehead, { ...there, currentMap: 1, ...more }, NOW).staysPut;
    expect(staysPut({ carriesTeleportBane: true })).toBe("teleport-bane");
    expect(staysPut({ isInForm: true })).toBe("in-form");
    expect(staysPut({ killsLeft: [[1]] })).toBe("world-closed");
    expect(staysPut({ isInForm: true, currentMap: 300 })).toBeNull();
  });
});

describe("the next Run", () => {
  const next = (end: RunEnd, given: Given = {}) => {
    const { at, why } = nextRun({ ...inputOf(given), end });
    return [(at - NOW) / MINUTE, why];
  };
  const done = { kind: "done" } as const;
  const resetIn = (minutes: number) => ({
    save: { reset: CLOCK + minutes * MINUTE },
  });

  it("comes at the daily reset, and at the latest in 60 minutes for a look", () => {
    expect(next(done)).toEqual([60, "look"]);
    expect(next(done, resetIn(20))).toEqual([20, "reset"]);
    expect(next(done, { save: { reset: null } })).toEqual([60, "look"]);
  });

  it("counts the time to the reset from when the app got the Save", () => {
    const receivedAt = NOW - 15 * MINUTE;
    const save = { ...resetIn(20).save, receivedAt };
    expect(next(done, { save })).toEqual([5, "reset"]);
  });

  it("comes every 5 minutes while the Save shows the old tries", () => {
    const save = { receivedAt: NOW - 5 * HOUR };
    expect(next(done, { save })).toEqual([5, "oldTries"]);
    // Or a Save of the new day came too soon after the tries were seen
    const newDay = { reset: CLOCK + 24 * HOUR - MINUTE };
    const triesSeen = { ...seen(0), seenAt: NOW - 2 * MINUTE };
    expect(next(done, { save: newDay, remembered: { triesSeen } })).toEqual([
      5,
      "oldTries",
    ]);
  });

  it("comes in 1 minute when its time was used up", () => {
    expect(next({ kind: "timeUp" })).toEqual([1, "timeUp"]);
  });

  it.each([
    ["failed", FAILED_WAIT, [5, 10, 20, 40, 60, 60]],
    ["stands", FAILED_WAIT, [5, 10, 20, 40, 60, 60]],
    ["frozen", FROZEN_WAIT, [1, 2, 4, 8, 10, 10]],
  ] as const)("doubles its wait: %s", (kind, limits, waits) => {
    const state = createBackOffState();
    for (const wait of waits) {
      const waitMinutes = backOffWait(state, limits);
      // Also with the reset sooner
      expect(next({ kind, waitMinutes }, resetIn(0.5))).toEqual([wait, kind]);
    }
  });

  it("comes at the next reset once a number did not read in 3 Runs in a row", () => {
    const unread = { runs: { HP: 3 }, at: NOW, reset: SAVE.reset };
    const failed = { kind: "failed", waitMinutes: 20 } as const;
    const remembered = { unread };
    expect(next(failed, { remembered })).toEqual([300, "unread"]);
    expect(next(done, { remembered })).toEqual([300, "unread"]);
    expect(
      next(failed, { remembered: { unread: { ...unread, runs: { HP: 2 } } } })
    ).toEqual([20, "failed"]);
    // A game that stands is not held up by it
    expect(next({ kind: "stands", waitMinutes: 5 }, { remembered })).toEqual([
      5,
      "stands",
    ]);
    expect(next(failed, { remembered, switches: NO_PLAY })).toEqual([
      20,
      "failed",
    ]);
  });

  it("comes in 5 minutes with no Save, and in 1 with an old one", () => {
    expect(next({ kind: "noSave" })).toEqual([5, "noSave"]);
    expect(next({ kind: "oldSave" })).toEqual([1, "oldSave"]);
  });

  it("looks every hour when there is nothing to do, whenever the reset is", () => {
    const { save } = resetIn(20);
    for (const given of [
      { save: { ...save, open: false } },
      { save: { ...save, allBeaten: true } },
      { save: { ...save, staysPut: "in-form" as const } },
      { save, switches: { play: false, buy: false } },
    ]) {
      expect(next(done, given)).toEqual([60, "look"]);
    }
  });
});

it("tells the next daily reset by our clock, also from a Save of a day before", () => {
  const reset = NOW + 5 * HOUR;
  expect(nextResetAt(SAVE, NOW)).toBe(reset);
  expect(nextResetAt(SAVE, reset - 1)).toBe(reset);
  expect(nextResetAt(SAVE, reset)).toBe(reset + 24 * HOUR);
  expect(nextResetAt(SAVE, reset + 30 * HOUR)).toBe(reset + 48 * HOUR);
  expect(nextResetAt({ ...SAVE, reset: null }, NOW)).toBeNull();
});
