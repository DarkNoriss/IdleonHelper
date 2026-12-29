// The Dashboard alerts of the app (#781, ADR 0113): asks the Research planning
// worker at each new Save and when a Research Run has ended, and publishes the
// answer. Of its own it computes nothing long (ADR 0014), and it starts nothing.
import type { DashboardAlertsState } from "../../shared/dashboard-alerts";
import { errorMessage } from "../../shared/error-message";
import {
  isLayoutRaised,
  researchAlerts,
  researchNotes,
  type SentAt,
} from "../../shared/research/alerts";
import type {
  ResearchLook,
  ResearchLookRequest,
  ResearchSeen,
} from "../../shared/research/look";
import type { SaveHolder } from "../save/save-holder";
import type { PlanningThread } from "../scripts/_shared/planning-thread";
import {
  createSaveAge,
  receivedAtOf,
  SAVE_TRAVEL_MS,
} from "../scripts/_shared/save-age";
import { createCancellationToken } from "../utils/cancellation-token";

export type AlertsDeps = {
  saves: Pick<
    SaveHolder,
    "latest" | "text" | "onSave" | "onLive" | "onCleared"
  >;
  /** Starts a worker of the alerts' own; asked again after one failed. */
  openThread: () => PlanningThread<ResearchLookRequest, ResearchLook>;
  /** What the Scripts saw, as it is now. */
  seen: () => ResearchSeen;
  /** When the Scripts sent their last input, as it is now. */
  sentAt: () => SentAt;
  publish: (state: DashboardAlertsState) => void;
  log: (level: "log" | "warn", message: string) => void;
  now?: () => number;
};

const RESEARCH_SCRIPT = "world7.research.research";

export const createAlerts = (deps: AlertsDeps) => {
  const { saves, publish, log, now = Date.now } = deps;
  const ageOf = createSaveAge();
  /** The last answer, with the Save it is by. */
  let had: {
    look: ResearchLook;
    receivedAt: number;
    builtAt: number;
    isKept: boolean;
  } | null = null;
  /** The Save last asked about, as it was then. */
  let asked: { text: string; isKept: boolean } | null = null;
  let isFailed = false;
  /** The character the layout alert was raised for; it is up until its gain is
   *  small. Not kept over an app start. */
  let layoutStandsFor: number | null = null;
  let thread: ReturnType<AlertsDeps["openThread"]> | null = null;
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
    const sent = deps.sentAt();
    const isShown = (of: keyof SentAt): boolean =>
      sent[of] === 0 || builtAt > sent[of] + SAVE_TRAVEL_MS;
    // A Save from before the last move says nothing of the layout now.
    if (isShown("layout")) {
      const stood =
        layoutStandsFor !== null && layoutStandsFor === look.character;
      layoutStandsFor = isLayoutRaised(look, stood) ? look.character : null;
    }
    tell({
      kind: "ready",
      receivedAt,
      isKeptSave: isKept,
      isUpdating: isAsking || isDirty,
      alerts: researchAlerts(look, {
        isShown,
        layoutStands: layoutStandsFor !== null,
      }),
      // A Lens may have been moved since, as the layout.
      notes: isShown("layout") ? researchNotes(look) : [],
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
      thread ??= deps.openThread();
      const answer = await thread.answer(
        {
          job: "look",
          text,
          receivedAt,
          isKept,
          now: now(),
          seen: deps.seen(),
        },
        token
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
    layoutStandsFor = null;
    isDirty = false;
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
      if (isOn && scriptId === RESEARCH_SCRIPT) {
        show();
        ask();
      }
    },
    stop: (): void => {
      isOn = false;
      forget();
      thread?.dispose();
      thread = null;
    },
  } as const;
};
