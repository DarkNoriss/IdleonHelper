// The Due list of the app (#674, ADR 0092): asks its worker at each new Save,
// after each Run and when something is predicted to come due, and publishes the
// answer. Of its own it computes nothing long (ADR 0014).
import type { DueListState } from "../../shared/due-list";
import { errorMessage } from "../../shared/error-message";
import type { AppState } from "../../types/scripts";
import type { RunEnd } from "../queue/run-asks";
import type { SaveHolder, SaveSnapshot } from "../save/save-holder";
import { createSaveAge } from "../scripts/_shared/save-age";
import { type AutoResult, isAutoMode } from "../scripts/define-script";
import { createCancellationToken } from "../utils/cancellation-token";
import { composeEntry, type EndedRun, isShown } from "./compose";
import type { DueListThread } from "./due-list-thread";
import type { AutoFacts, DueRow } from "./entry";
import { DUE_TABLE } from "./table";
import type { DueRequestFacts, MadePlan, RawEntry } from "./work-out";

/** With nothing predicted, and after a look that failed. */
const LOOK_AGAIN_MS = 60 * 60_000;
const FAILED_AGAIN_MS = 5 * 60_000;
/** One that comes due at once is still asked with a pause between. */
const LEAST_WAIT_MS = 1000;

/** A Run as the Queue tells of its end. */
export type RunThatEnded = {
  readonly scriptId: string;
  readonly args: readonly unknown[];
  readonly jobs?: readonly string[] | undefined;
  readonly startedAt: number;
  readonly end: RunEnd;
};

export type DueListDeps = {
  saves: Pick<
    SaveHolder,
    "latest" | "text" | "onSave" | "onLive" | "onCleared"
  >;
  /** Starts a worker of the list's own; asked again after one failed. */
  openThread: () => DueListThread;
  state: () => AppState;
  /** By Script id: each Auto that is in the Queue, or was. */
  autos: () => Record<string, AutoFacts>;
  /** When the last whole Run of an Auto that did its work started, by Script
   *  id, from before this app start. */
  lastDoneAt: () => Record<string, number>;
  publish: (state: DueListState) => void;
  log: (level: "log" | "warn", message: string) => void;
  /** The rows the worker answers for. */
  table?: readonly DueRow[];
  now?: () => number;
};

/** A plan that would tell more. */
type Wanted = { readonly entryId: string; readonly key: string };

/** What an Auto's Run says of itself; nothing for any other end. */
const resultOf = (end: RunEnd): Partial<AutoResult> =>
  end.how === "completed"
    ? ((end.result as Partial<AutoResult> | null | undefined) ?? {})
    : {};

export const createDueList = (deps: DueListDeps) => {
  const { saves, publish, log, table = DUE_TABLE, now = Date.now } = deps;
  const ageOf = createSaveAge();
  /** What Runs did that the Save cannot show yet, oldest first. */
  let ends: EndedRun[] = [];
  let lastDoneAt: Record<string, number> = {};
  /** The last answer, with the Save it is by. */
  let had: {
    raw: readonly RawEntry[];
    text: string;
    receivedAt: number;
    builtAt: number;
    askedAt: number;
  } | null = null;
  let isFailed = false;
  /** Of the Save in `text` only. */
  let plans: { text: string; made: Record<string, MadePlan> } | null = null;
  let listThread: DueListThread | null = null;
  let planThread: DueListThread | null = null;
  let isAsking = false;
  let isDirty = false;
  let isPlanning = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let published = "";
  let autosThen = "";
  /** Cancelled when the player signs out, and at the end. */
  let account = createCancellationToken();
  let isOn = false;

  const wake = (atMs: number): void => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(ask, Math.max(LEAST_WAIT_MS, atMs - now()));
  };

  const tell = (state: DueListState): void => {
    const text = JSON.stringify(state);
    if (text !== published) {
      published = text;
      publish(state);
    }
  };

  /** Puts the list together from what is known; returns the plan wanted. */
  const show = (): Wanted | null => {
    const save = saves.latest();
    if (save === null) {
      tell({ kind: "noSave" });
      return null;
    }
    if (had === null) {
      tell({ kind: isFailed ? "failed" : "reading" });
      return null;
    }
    const at = now();
    const { raw, receivedAt, builtAt, askedAt } = had;
    const composed = raw.flatMap((one) => {
      const row = table.find(({ id }) => id === one.id);
      return row === undefined
        ? []
        : [
            composeEntry(row, one, {
              receivedAt,
              builtAt,
              askedAt,
              now: at,
              ends,
            }),
          ];
    });
    const [wanted = null] = composed.flatMap(({ entry, wantsPlan }) =>
      wantsPlan === null ? [] : [{ entryId: entry.id, key: wantsPlan }]
    );
    tell({
      kind: "ready",
      entries: composed.map(({ entry }) => entry),
      receivedAt,
      isKeptSave: save.fromCache,
      // Also while a plan is on its way that an entry needs to tell.
      isUpdating: isAsking || isDirty || isPlanning || wanted !== null,
    });
    wake(
      Math.min(
        at + LOOK_AGAIN_MS,
        ...composed.flatMap(({ changesAt }) => changesAt ?? [])
      )
    );
    return wanted;
  };

  const requestFacts = (text: string, save: SaveSnapshot): DueRequestFacts => ({
    text,
    receivedAt: receivedAtOf(save, ageOf(save)),
    now: now(),
    state: deps.state(),
    autos: deps.autos(),
    lastDoneAt,
  });

  const failed = (what: string, error: unknown): void => {
    log("warn", `the Due list ${what} - ${errorMessage(error)}`);
  };

  const plan = async ({ entryId, key }: Wanted): Promise<void> => {
    const text = saves.text();
    const save = saves.latest();
    if (isPlanning || text === null || save === null) {
      return;
    }
    isPlanning = true;
    const token = account;
    // An entry whose plan fails says that there is none.
    let made: MadePlan = { key, answer: "failed" };
    try {
      planThread ??= deps.openThread();
      made = await planThread.answer(
        { ask: "plan", entryId, ...requestFacts(text, save) },
        token
      );
    } catch (error) {
      if (!token.isCancelled()) {
        failed(`could not plan for ${entryId}`, error);
      }
    }
    // It holds what its planners built, and the next plan may be hours away.
    planThread?.dispose();
    planThread = null;
    isPlanning = false;
    if (token.isCancelled()) {
      return;
    }
    if (plans?.text !== text) {
      plans = { text, made: {} };
    }
    plans.made[entryId] = made;
    ask();
  };

  const look = async (): Promise<void> => {
    const text = saves.text();
    const save = saves.latest();
    if (text === null || save === null) {
      return;
    }
    const token = account;
    const askedAt = now();
    const builtAt = ageOf(save);
    try {
      listThread ??= deps.openThread();
      const raw = await listThread.answer(
        {
          ask: "list",
          plans: plans?.text === text ? plans.made : {},
          ...requestFacts(text, save),
        },
        token
      );
      const receivedAt = receivedAtOf(save, builtAt);
      had = { raw, text, receivedAt, builtAt, askedAt };
      // Not before: what the older Save said was still on show.
      ends = ends.filter((end) => !isShown(end, builtAt));
      isFailed = false;
    } catch (error) {
      if (token.isCancelled()) {
        return;
      }
      failed("could not be worked out", error);
      // What it said may be of another Save, and a Run could go by it.
      had = null;
      isFailed = true;
      listThread?.dispose();
      listThread = null;
      wake(now() + FAILED_AGAIN_MS);
    }
  };

  /** One look at a time; a change meanwhile makes one more. */
  function ask(): void {
    if (!isOn || saves.latest() === null) {
      return;
    }
    if (isAsking) {
      isDirty = true;
      return;
    }
    isAsking = true;
    isDirty = false;
    void look().finally(() => {
      isAsking = false;
      if (!isOn) {
        return;
      }
      const again = isDirty;
      const wanted = show();
      if (again) {
        ask();
      } else if (wanted !== null) {
        void plan(wanted);
      }
    });
    show();
  }

  const stopWork = (): void => {
    account.cancel();
    account = createCancellationToken();
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    had = null;
    plans = null;
    isDirty = false;
    isFailed = false;
  };

  return {
    start: (): void => {
      isOn = true;
      lastDoneAt = { ...deps.lastDoneAt(), ...lastDoneAt };
      autosThen = JSON.stringify(deps.autos());
      saves.onSave(ask);
      // One that came as kept from before turned out to be the server's.
      saves.onLive(() => {
        if (had !== null && had.text === saves.text()) {
          show();
        }
      });
      saves.onCleared(() => {
        stopWork();
        ends = [];
        lastDoneAt = {};
        show();
      });
      ask();
    },

    /** At once, before anybody else hears of the end: what the Run did is gone
     *  from the list, and one more look goes by what it remembered. */
    runEnded: ({
      scriptId,
      args,
      jobs,
      startedAt,
      end,
    }: RunThatEnded): void => {
      const [mode] = args;
      const isAuto = isAutoMode(args) || typeof mode !== "string";
      const { work = null, jobs: chosen } = resultOf(end);
      // What the Run says it did, before what it was asked for.
      const only = chosen ?? jobs ?? null;
      const at = now();
      // One that did nothing changes nothing in the list.
      if (work?.kind !== "away") {
        ends.push({
          scriptId,
          mode: isAuto ? null : mode,
          jobs: only,
          work,
          at,
        });
      }
      if (isAuto && only === null && work?.kind === "done") {
        // One that the daily reset came into is of the day before (#675).
        lastDoneAt = { ...lastDoneAt, [scriptId]: startedAt };
      }
      if (isOn) {
        show();
        ask();
      }
    },

    /** The Queue changed: another setting or switch of an Auto can make
     *  something else due. */
    queueChanged: (): void => {
      if (!isOn) {
        return;
      }
      const autos = JSON.stringify(deps.autos());
      if (autos !== autosThen) {
        autosThen = autos;
        ask();
      }
    },

    stop: (): void => {
      isOn = false;
      stopWork();
      listThread?.dispose();
      planThread?.dispose();
      listThread = null;
      planThread = null;
    },
  } as const;
};

/** The app may get the same game data again hours later (#408), and the times
 *  of a Save count from when it was new. */
const receivedAtOf = (
  { lastUpdated, receivedAt }: SaveSnapshot,
  builtAt: number
): number => (builtAt > 0 ? builtAt : (lastUpdated ?? receivedAt));
