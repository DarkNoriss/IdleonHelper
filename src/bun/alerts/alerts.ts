// The Dashboard alerts of one feature (#781, #822, ADR 0113, 0120): asks the
// feature's planning worker at each new Save and when one of its Runs has
// ended, and publishes the answer. Of its own it computes nothing long (ADR
// 0014), and it starts nothing.
import type {
  DashboardAlert,
  DashboardAlertsState,
  DashboardNote,
} from "../../shared/dashboard-alerts";
import { errorMessage } from "../../shared/error-message";
import type { SaveHolder } from "../save/save-holder";
import type { PlanningThread } from "../scripts/_shared/planning-thread";
import {
  createSaveAge,
  receivedAtOf,
  SAVE_TRAVEL_MS,
} from "../scripts/_shared/save-age";
import { createCancellationToken } from "../utils/cancellation-token";

/** How long a look may take. After that its worker is taken for hung, and the
 *  feature's alerts for failed, so the others' are not held up. */
export const LOOK_LIMIT_MS = 60_000;

/** The Save to look at. */
export type SaveToLookAt = {
  readonly text: string;
  /** When the app got it, by our clock. */
  readonly receivedAt: number;
  /** One the app kept from before, not the server's. */
  readonly isKept: boolean;
  readonly now: number;
};

/** What one feature has to tell, and how it finds out. */
export type AlertSource<Request, Look> = {
  /** The Scripts whose Run may change it. */
  readonly scriptIds: readonly string[];
  /** Starts a worker of the alerts' own; asked again after one failed. */
  readonly openThread: () => PlanningThread<Request, Look>;
  readonly requestOf: (save: SaveToLookAt) => Request;
  /** Cheap: asked often on the main thread. `isShown` says whether the Save
   *  looked at shows what was sent at a time, 0 for nothing sent. */
  readonly tell: (
    look: Look,
    isShown: (sentAt: number) => boolean
  ) => { alerts: DashboardAlert[]; notes: DashboardNote[] };
  /** The player signed out. */
  readonly forget?: () => void;
};

export type AlertsDeps<Request, Look> = {
  saves: Pick<
    SaveHolder,
    "latest" | "text" | "onSave" | "onLive" | "onCleared"
  >;
  source: AlertSource<Request, Look>;
  publish: (state: DashboardAlertsState) => void;
  log: (level: "log" | "warn", message: string) => void;
  now?: () => number;
};

const withLimit = <T>(answer: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`no answer in ${LOOK_LIMIT_MS / 1000} s`)),
      LOOK_LIMIT_MS
    );
  });
  return Promise.race([answer, limit]).finally(() => clearTimeout(timer));
};

export const createAlerts = <Request, Look>(
  deps: AlertsDeps<Request, Look>
) => {
  const { saves, source, publish, log, now = Date.now } = deps;
  const ageOf = createSaveAge();
  /** The last answer, with the Save it is by. */
  let had: {
    look: Look;
    receivedAt: number;
    builtAt: number;
    isKept: boolean;
  } | null = null;
  /** The Save last asked about, as it was then. */
  let asked: { text: string; isKept: boolean } | null = null;
  let isFailed = false;
  let thread: PlanningThread<Request, Look> | null = null;
  let isAsking = false;
  let isDirty = false;
  let published = "";
  /** Cancelled when the player signs out, and at the end. */
  let account = createCancellationToken();
  let isOn = false;

  const tell = (state: DashboardAlertsState): void => {
    const text = JSON.stringify(state);
    if (text !== published) {
      published = text;
      publish(state);
    }
  };

  const show = (): void => {
    if (saves.latest() === null) {
      tell({ kind: "noSave" });
      return;
    }
    if (had === null) {
      tell({ kind: isFailed ? "failed" : "checking" });
      return;
    }
    const { look, receivedAt, builtAt, isKept } = had;
    tell({
      kind: "ready",
      receivedAt,
      isKeptSave: isKept,
      isUpdating: isAsking || isDirty,
      ...source.tell(
        look,
        (sentAt) => sentAt === 0 || builtAt > sentAt + SAVE_TRAVEL_MS
      ),
      notWorkedOut: [],
    });
  };

  const look = async (): Promise<void> => {
    const text = saves.text();
    const save = saves.latest();
    if (text === null || save === null) {
      return;
    }
    const token = account;
    const builtAt = ageOf(save);
    const receivedAt = receivedAtOf(save, builtAt);
    const isKept = save.fromCache;
    asked = { text, isKept };
    try {
      thread ??= source.openThread();
      const answer = await withLimit(
        thread.answer(
          source.requestOf({ text, receivedAt, isKept, now: now() }),
          token
        )
      );
      if (token.isCancelled()) {
        return;
      }
      had = { look: answer, receivedAt, builtAt, isKept };
      isFailed = false;
    } catch (error) {
      if (token.isCancelled()) {
        return;
      }
      log(
        "warn",
        `the Dashboard alerts could not be worked out - ${errorMessage(error)}`
      );
      // What they said may be of another Save.
      had = null;
      isFailed = true;
      thread?.dispose();
      thread = null;
    }
  };

  /** One look at a time; a change meanwhile makes one more. */
  const ask = (): void => {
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
      show();
      if (again) {
        ask();
      }
    });
    show();
  };

  const forget = (): void => {
    account.cancel();
    account = createCancellationToken();
    had = null;
    asked = null;
    isFailed = false;
    source.forget?.();
    isDirty = false;
  };

  /** What the answer goes by, besides the Save, is another now. */
  const lookAgain = (): void => {
    if (isOn) {
      show();
      ask();
    }
  };

  return {
    start: (): void => {
      isOn = true;
      saves.onSave(ask);
      // One that came as kept from before turned out to be the server's.
      saves.onLive(() => {
        if (asked?.isKept && asked.text === saves.text()) {
          ask();
        }
      });
      saves.onCleared(() => {
        forget();
        show();
      });
      show();
      ask();
    },
    /** A Run may have moved, bought or rolled, or read what no Save says. */
    runEnded: ({ scriptId }: { readonly scriptId: string }): void => {
      if (source.scriptIds.includes(scriptId)) {
        lookAgain();
      }
    },
    lookAgain,
    stop: (): void => {
      isOn = false;
      forget();
      thread?.dispose();
      thread = null;
    },
  } as const;
};
