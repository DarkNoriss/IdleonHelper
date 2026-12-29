// One start of the app for the Daily Auto's tests: the real Queue engine with
// made-up Scripts, entries, Saves and a clock.

import { afterEach, beforeEach, jest } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DailyAutoState } from "../../../shared/daily-auto";
import type {
  DueEntry,
  DueListState,
  DueState,
} from "../../../shared/due-list";
import type { RawJson } from "../../../types/raw-json";
import type { AppState, ScriptMap } from "../../../types/scripts";
import { createDueList } from "../../due-list/due-list";
import type { DueListThread } from "../../due-list/due-list-thread";
import type { DueFacts, DueRow, Told } from "../../due-list/entry";
import type { DueRequest } from "../../due-list/work-out";
import type { Game } from "../../game/game";
import { openGameRun } from "../../game/game-run";
import { createAutosQueue } from "../../queue/autos-queue";
import { createKeptAutos, KEPT_AUTOS_FILE } from "../../queue/kept-autos";
import { onNewGameClock } from "../../queue/new-game-clock";
import { type OwnerMark, takeOwnerMark } from "../../queue/owner-mark";
import { secondsToResetOf } from "../../save/game-clock";
import { createSaveHolder } from "../../save/save-holder";
import {
  type AutoResult,
  defineScript,
  type WorkEnd,
} from "../../scripts/define-script";
import { createCancellationToken, delay } from "../../utils/cancellation-token";
import { createDailyAuto, type DailyStep } from "../daily-auto";
import { KEPT_DAILY_FILE, type KeptDaily } from "../kept-daily";
import type { ShortEntry } from "../short-entries";

export const advance = (ms: number) =>
  // Bun 1.5 has it; the pinned bun-types (1.4.4) do not declare it yet.
  (
    jest as unknown as {
      advanceTimersByTimeAsync: (ms: number) => Promise<void>;
    }
  ).advanceTimersByTimeAsync(ms);

export const HOUR = 3_600_000;
export const MINUTE = 60_000;
export const DAY_S = 86_400;
export const IDS = ["bake", "sweep", "paint"] as const;
type Id = (typeof IDS)[number];

let dir = "";
const apps: { crash: () => void }[] = [];
/** Each test of the file that calls this has its own data folder and clock. */
export const useDataFolder = (): void => {
  beforeEach(() => {
    jest.useFakeTimers();
    dir = mkdtempSync(join(tmpdir(), "daily-auto-"));
  });
  afterEach(() => {
    for (const app of apps.splice(0)) {
      app.crash();
    }
    jest.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });
};

/** In the test's data folder. */
export const dataFile = (name: string): string => join(dir, name);
/** The app of a test that puts its own together: it ends with the test. */
export const keepApp = (app: { crash: () => void }): void =>
  void apps.push(app);

export const file = () => join(dir, KEPT_DAILY_FILE);
export const onDisk = () =>
  JSON.parse(readFileSync(file(), "utf8")) as KeptDaily;

/** What the kept Autos say of `bake`. */
export const keptBake = () => {
  const path = join(dir, KEPT_AUTOS_FILE);
  // It is not written before there is something to keep.
  if (!existsSync(path)) {
    return undefined;
  }
  const { autos } = JSON.parse(readFileSync(path, "utf8")) as {
    autos: { scriptId: string; itemId: string; isOn: boolean }[];
  };
  return autos.find(({ scriptId }) => scriptId === "script.bake");
};

/** How the next Runs of each Script end; "done" when none is left. */
export type End = WorkEnd | "throws" | "nothingSaid" | { onlyJobs: string[] };
type Ends = Partial<Record<Id, End[]>>;

export const failed = (mayTryAgain = true): WorkEnd => ({
  kind: "failed",
  why: "a click was lost",
  mayTryAgain,
});

/** The Run did nothing: another Auto has the character off its map. */
export const AWAY: WorkEnd = {
  kind: "away",
  why: "bake took the character off its map and brings it back first",
};

/** Made-up short entries. "mop" and "dust" are of one Script, and "mop" and
 *  "frame" belong to no Daily step. */
export const SHORTS = [
  { id: "crumbs", of: "bake", step: "bake" },
  { id: "dust", of: "sweep", step: "sweep" },
  { id: "mop", of: "sweep", step: null },
  { id: "frame", of: "paint", step: null },
] as const;
type ShortId = (typeof SHORTS)[number]["id"];

/** A step that is due once after each daily reset: its Auto has work at all
 *  times, and a Run counts for the Game day in which it started (#675). */
const onceADay = ({ save, receivedAt, now, lastDoneAt }: DueFacts): Told => {
  const { TimeAway } = save.data as unknown as { TimeAway: string };
  const { ShopRestock } = JSON.parse(TimeAway) as { ShopRestock: number };
  const resetAt = receivedAt + ShopRestock * 1000;
  const state =
    now >= resetAt
      ? "not known"
      : lastDoneAt !== null && lastDoneAt >= resetAt - DAY_S * 1000
        ? "not due"
        : "due";
  return {
    parts: [
      {
        label: "Cycle",
        does: ["cycle"],
        state,
        why: `once a day: ${state}`,
        fromMemory: true,
        until: resetAt,
      },
    ],
    next: [
      { at: resetAt, what: "the daily reset", atMost: false, byRate: false },
    ],
  };
};

/**
 * One start of the app on the test's data folder: the Queue engine, the kept
 * Autos and the Daily Auto, wired as the app does it. Each Script works for a
 * second and its Auto comes back in an hour, or in ten minutes when more is
 * left. The Due list follows by hand; `answer` settles it at once by default.
 */
export const startApp = ({
  ends = {},
  startsOn = true,
  knowsArgs = true,
  mark = takeOwnerMark(dir),
  hasRealList = false,
  bakeIsOnceADay = false,
  startsOver = true,
  worksFor = {},
  checkTakes = 0,
  shorts: shortIds = [],
  shortEnds = [],
  bakeStays = false,
  awayMinutes = 5,
}: {
  ends?: Ends;
  startsOn?: boolean;
  knowsArgs?: boolean;
  mark?: OwnerMark;
  /** The app's own Due list, with a made-up worker. */
  hasRealList?: boolean;
  /** With the app's list: `bake` is due once after each daily reset, by
   *  when it was last done. */
  bakeIsOnceADay?: boolean;
  /** Whether a Script starts over after a freeze. */
  startsOver?: boolean;
  /** How long the Runs of a Script take; a second by default. */
  worksFor?: Partial<Record<Id, number>>;
  /** How long the Freeze check goes on after a Script has returned. */
  checkTakes?: number;
  /** The short entries of the table; none is due until `says` has it. */
  shorts?: readonly ShortId[];
  /** How the next Runs for short entries end; "done" when none is left. */
  shortEnds?: End[];
  /** `bake` comes back every 4 minutes and keeps the character off its map
   *  until then when its own Run is the next, as the Sushi Station does; the
   *  others then do nothing and look again in 5 minutes. */
  bakeStays?: boolean;
  /** When a Run that found the character away looks again. */
  awayMinutes?: number;
} = {}) => {
  const ran: string[] = [];
  /** What each Run of an Auto heard comes before its own next one, were that
   *  due at once. */
  const beforeNext: [id: string, before: string | null | undefined][] = [];
  const says: Record<string, DueState> = {};
  const byRun = new Set<string>();
  /** With the app's list: the steps with one more job, switched off. */
  const offs = new Set<string>();
  let looks = 0;
  let hasSettings = knowsArgs;
  let isBlocked = false;
  let isDead = false;
  let isBackendGone = false;
  let holdsAnswer = false;
  let receivedAt = 0;
  let list: DueListState = { kind: "noSave" };
  const states: DailyAutoState[] = [];
  let isAway = false;
  const saves = createSaveHolder();
  const kept = createKeptAutos({
    file: join(dir, KEPT_AUTOS_FILE),
    mark,
    publishNote: () => {},
    log: () => {},
    isBorrowed: (itemId) => daily.isBorrowed(itemId),
  });
  const steps: DailyStep[] = IDS.map((id) => ({
    id,
    name: id,
    page: "somewhere",
    spends: "flour",
    script: { id: `script.${id}`, jobs: "all" },
    startsOn,
  }));
  const shorts: ShortEntry[] = SHORTS.filter(({ id }) =>
    shortIds.includes(id)
  ).map(({ id, of, step }) => ({
    id,
    name: id,
    page: "somewhere",
    spends: "water",
    step,
    script: { id: `script.${of}`, jobs: [id] },
    startsOn,
  }));
  const comesDue: Record<string, number> = {};
  const engine = createAutosQueue(
    {
      openRun: (run, options) =>
        openGameRun(
          { create: () => ({}) as Game, cancel: () => {} },
          run,
          options
        ),
      openProbeRun: () => {
        throw new Error("no Probes in this test");
      },
      emit: (snapshot) => {
        if (!isDead) {
          kept.keep(snapshot);
          dueList?.queueChanged();
          daily.queueChanged();
        }
      },
      addNotice: () => {},
      ...(checkTakes > 0 && {
        watchRun: (run) => ({
          game: run.game,
          ended: () => delay(checkTakes, createCancellationToken()),
        }),
      }),
      isBlocked: () => isBlocked,
      onEmptied: () => {
        if (!isDead) {
          kept.forgetLost();
        }
      },
      onFailedOut: (itemId) => {
        if (isBackendGone) {
          kept.lose(itemId);
        }
      },
      onRunEnded: (run) => {
        dueList?.runEnded(run);
        if (!isDead && !hasRealList) {
          update();
        }
      },
      transcript: { begin: () => {}, end: () => {} },
    },
    { kept: () => kept, daily: () => daily }
  );
  const daily = createDailyAuto({
    steps,
    shorts,
    queue: engine,
    argsOf: (id) => (hasSettings ? ["auto", { of: id }] : null),
    onBorrowedKept: () => kept.keepAgain(),
    file: file(),
    mark,
    publish: (state) => states.push(state),
    log: () => {},
    writeAgainMs: 1000,
  });
  const entries = (): DueEntry[] => [
    ...shorts.map(({ id, name, step }): DueEntry => {
      const state = says[id] ?? "not due";
      return {
        id,
        kind: "short",
        step,
        name,
        page: "somewhere",
        spends: "water",
        state,
        isByRun: byRun.has(id),
        why: [`the list says ${state}`],
        next:
          state === "due" || comesDue[id] === undefined
            ? null
            : { at: comesDue[id], what: "it is full", atMost: false },
      };
    }),
    ...steps.map(({ id, name }): DueEntry => ({
      id,
      kind: "step",
      step: null,
      name,
      page: "somewhere",
      spends: "flour",
      state: says[id] ?? "due",
      isByRun: byRun.has(id),
      why: [`the list says ${says[id] ?? "due"}`],
      next: null,
    })),
  ];
  const tellList = (given: Partial<DueListState> = {}): void => {
    list = {
      kind: "ready",
      entries: entries(),
      receivedAt,
      isKeptSave: false,
      isUpdating: false,
      ...given,
    } as DueListState;
    daily.listCame(list);
  };
  /** The list looks again: its answer comes a moment later. */
  const update = (): void => {
    tellList({ isUpdating: true });
    if (!holdsAnswer) {
      setTimeout(() => !isDead && tellList(), 5);
    }
  };
  engine.registerScripts(
    IDS.map((id) =>
      defineScript<unknown[], unknown>({
        id: `script.${id}`,
        name: id,
        isAuto: ([mode]) => mode === "auto",
        startsOver: () => startsOver,
        run: async ({ args, jobs, token, beforeNextRun }) => {
          ran.push(
            jobs !== undefined
              ? `${id}[${jobs.join()}]`
              : args[0] === "auto"
                ? id
                : `${id}:${String(args[0])}`
          );
          await delay(worksFor[id] ?? 1000, token);
          if (args[0] !== "auto") {
            return undefined;
          }
          beforeNext.push([id, beforeNextRun?.(Date.now())]);
          if (bakeStays && id === "bake") {
            const nextRunAt = Date.now() + 4 * MINUTE;
            isAway = beforeNextRun?.(nextRunAt) === null;
            return {
              nextRunAt,
              work: { kind: "done" },
            } satisfies AutoResult;
          }
          const end: End = isAway
            ? AWAY
            : ((jobs === undefined ? ends[id] : shortEnds)?.shift() ?? {
                kind: "done",
              });
          if (end === "throws") {
            throw new Error("the game is gone");
          }
          if (typeof end === "object" && "onlyJobs" in end) {
            return {
              nextRunAt: Date.now() + HOUR,
              work: { kind: "done" },
              jobs: end.onlyJobs,
            } satisfies AutoResult;
          }
          const nextRunAt =
            Date.now() +
            (end === "nothingSaid"
              ? HOUR
              : end.kind === "moreToday"
                ? HOUR / 6
                : end.kind === "away"
                  ? awayMinutes * MINUTE
                  : HOUR);
          return end === "nothingSaid"
            ? { nextRunAt }
            : ({ nextRunAt, work: end } satisfies AutoResult);
        },
      })
    )
  );
  const worker = { fails: false };
  const dueList = hasRealList
    ? createDueList({
        saves,
        openThread: () => ({
          answer: (async (request: DueRequest) => {
            await delay(5, createCancellationToken());
            if (worker.fails) {
              throw new Error("no worker");
            }
            return IDS.map((id) => ({
              id,
              told:
                bakeIsOnceADay && id === "bake"
                  ? onceADay({
                      save: JSON.parse(request.text) as RawJson,
                      receivedAt: request.receivedAt,
                      now: request.now,
                      lastDoneAt: request.lastDoneAt["script.bake"] ?? null,
                    } as DueFacts)
                  : {
                      parts: [
                        {
                          label: id,
                          does: ["all"],
                          state: says[id] ?? "due",
                          why: `the Save says ${says[id] ?? "due"}`,
                        },
                        ...(offs.has(id)
                          ? [
                              {
                                label: "another job",
                                does: ["another"],
                                state: "not due" as const,
                                why: "its switch is off",
                                isOff: true,
                              },
                            ]
                          : []),
                      ],
                      next: [],
                    },
              error: null,
              lacksPlan: null,
            }));
          }) as unknown as DueListThread["answer"],
          dispose: () => {},
        }),
        state: () => ({}) as AppState,
        autos: () => ({
          "script.bake": { isOn: true, args: [looks], otherModes: [] },
        }),
        lastDoneAt: () => ({}),
        publish: (state) => daily.listCame(state),
        log: () => {},
        table: steps.map(({ id, name, script }): DueRow => ({
          id,
          kind: "step",
          name,
          script: { id: script.id as keyof ScriptMap, jobs: "all" },
          due: () => null,
          spends: "flour",
          startsOn,
          page: "dashboard",
          summary: () => "",
        })),
      })
    : null;
  kept.bringBack(engine);
  daily.bringBack();
  onNewGameClock(saves, (save, clock) => {
    engine.releaseReturned();
    daily.saveCame({ clock, resetAt: clock + secondsToResetOf(save)! });
  });
  saves.onCleared(daily.signedOut);
  // As in the app: the list looks at a Save before the Daily Auto hears of it.
  if (dueList === null) {
    saves.onSave((save) => {
      receivedAt = save.receivedAt;
      update();
    });
  } else {
    dueList.start();
  }

  const app = {
    engine,
    daily,
    saves,
    ran,
    beforeNext,
    says,
    comesDue,
    states,
    byRun,
    offs,
    worker,
    /** The app's list looks again at the Save it has, as after a changed
     *  setting. */
    lookAgain: () => {
      looks++;
      dueList?.queueChanged();
    },
    /** The window tells the settings of the Autos. */
    settingsCome: () => {
      hasSettings = true;
      daily.settingsCame();
    },
    update,
    tellList,
    isAway: () => isAway,
    state: () => states.at(-1)!,
    steps: () =>
      Object.fromEntries(states.at(-1)!.steps.map((s) => [s.id, s.state])),
    short: (id: ShortId) => states.at(-1)!.shorts.find((s) => s.id === id)!,
    step: (id: Id) => states.at(-1)!.steps.find((s) => s.id === id)!,
    autos: () => engine.get().queue.map(({ scriptName }) => scriptName),
    itemOf: (id: Id) =>
      engine.get().queue.find((i) => i.scriptName === id)!.itemId,
    /** Whether its Auto may not look by itself now. */
    held: (id: Id) =>
      daily.isHeld({
        itemId:
          engine.get().queue.find((i) => i.scriptName === id)?.itemId ?? "",
        scriptId: `script.${id}` as keyof ScriptMap,
        args: ["auto"],
      }),
    enqueue: (id: Id, mode = "auto") =>
      engine.enqueue(
        `script.${id}` as keyof ScriptMap,
        mode === "auto" ? ["auto", { of: `script.${id}` }] : [mode]
      ).itemId,
    /** An item that waits in the Queue for its time, as a hunt does between two
     *  rounds. */
    enqueueLater: (id: Id, mode: string, ms: number) => {
      const { itemId } = engine.enqueue(`script.${id}` as keyof ScriptMap, [
        mode,
      ]);
      engine.get().queue.find((i) => i.itemId === itemId)!.nextRunAt += ms;
      return itemId;
    },
    /** The list keeps its answer back until `tellList`. */
    holdAnswers: (is = true) => {
      holdsAnswer = is;
    },
    block: (is: boolean) => {
      isBlocked = is;
    },
    unblock: () => {
      isBlocked = false;
      engine.goOn();
    },
    loseBackend: (is = true) => {
      isBackendGone = is;
    },
    /** A Save of the game's clock; the reset is `toReset` seconds away. */
    save: (
      clock: number,
      toReset: number,
      fromCache = false,
      lastUpdated?: number
    ) => {
      saves.put(
        JSON.stringify({
          lastUpdated,
          data: {
            Sushi: [],
            TimeAway: JSON.stringify({
              GlobalTime: clock,
              ShopRestock: toReset,
            }),
          },
        }),
        { fromCache }
      );
    },
    crash: () => {
      if (isDead) {
        return;
      }
      isDead = true;
      dueList?.stop();
      daily.stop();
      kept.stop();
      engine.stopAll();
      if (mark.isOwner) {
        mark.release();
      }
    },
  };
  apps.push(app);
  return app;
};

export type App = ReturnType<typeof startApp>;

/** The app is started and the game wrote a Save after that. */
export const startToday = async (
  options: Parameters<typeof startApp>[0] = {},
  clock = 1000
) => {
  const app = startApp(options);
  app.save(clock, DAY_S - clock);
  await advance(10);
  app.save(clock + 300, DAY_S - clock - 300);
  await advance(10);
  return app;
};
