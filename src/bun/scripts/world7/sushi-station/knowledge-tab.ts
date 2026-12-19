// The Knowledge tab (#251, ADR 0013): banked Knowledge EXP becomes levels
// only while the station's BONUS tab is open, one level per Tier every 10
// frames, with no click. Auto opens it after the park when a level is
// pending, waits until no "LEVEL UP" badge is left and goes back to the
// SUSHI tab. Never inside a Burst: Wind chains only advance on the SUSHI tab.

import {
  type KnowledgeBank,
  type KnowledgeLevels,
  levelsTaken,
  pendingKnowledge,
} from "@/shared/sushi/knowledge";
import { knowledgeStep, stepLine } from "@/shared/sushi/next-steps";
import type { Game, Point, Target } from "../../../game/game";
import type { CancellationToken } from "../../../utils/cancellation-token";
import { STATION_TABS, type StationLog } from "./station";
import { SUSHI_CLICK_OPTIONS, SUSHI_PATH } from "./sushi-station-constants";

/** The BONUS tab label (#209). */
export const BONUS_TAB: Point = { x: 925, y: 70 };
/** The SUSHI tab label, clicked when its Sighting is missing (#209). */
export const SUSHI_TAB: Point = { x: 787, y: 70 };

/**
 * The white "LEVEL UP" text of a badge, cut from the #209 Frame
 * `06-bonus-tab.png` with the white matcher: 0.91-1.0 on its two badges,
 * at most 0.6 anywhere else on the Frames tried.
 */
export const LEVEL_UP_BADGE: Target = {
  image: `${SUSHI_PATH}/knowledge_level_up`,
  matcher: {
    kind: "hsv",
    lower: { h: 0, s: 0, v: 200 },
    upper: { h: 180, s: 60, v: 255 },
  },
  region: { x: 8, y: 78, width: 742, height: 367 },
  threshold: 0.85,
};

/** How long Auto waits for the badges to go (ADR 0013). */
export const KNOWLEDGE_WAIT_MS = 10_000;
/** Between two looks for the badges, and for the tab strip. */
export const KNOWLEDGE_POLL_MS = 250;
/** Looks for the SUSHI tab after its click before the Cycle stops. */
export const SUSHI_TAB_LOOKS = 4;

export type KnowledgeTabRun = {
  game: Game;
  token: CancellationToken;
  log: StationLog;
  /** The levels pending, from the Save and Auto's own Creations since. */
  pending: readonly KnowledgeLevels[];
  /** Waits between looks; tests pass a no-op. */
  pause?: (ms: number) => Promise<void>;
};

export type KnowledgeTabResult = {
  /** The levels taken: `pending` once no badge is left, else none. */
  readonly taken: readonly KnowledgeLevels[];
  /** False when the SUSHI tab did not come back: the Cycle stops. */
  readonly backOnSushi: boolean;
};

const onSushiTab = async (game: Game): Promise<Point | null | true> => {
  const seen = await game.look(STATION_TABS);
  if (seen.sushiTab.length === 0 && seen.upgradeTab.length > 0) {
    return true;
  }
  return seen.sushiTab[0]?.point ?? null;
};

/**
 * Opens the Knowledge tab, waits until no "LEVEL UP" badge is seen (at most
 * `KNOWLEDGE_WAIT_MS`), then clicks the SUSHI tab and confirms it from the
 * tab strip.
 */
export const takeKnowledgeLevels = async (
  run: KnowledgeTabRun
): Promise<KnowledgeTabResult> => {
  const { game, token, log } = run;
  const pause = run.pause ?? ((ms: number) => Bun.sleep(ms));
  const step = knowledgeStep(run.pending);
  if (step === null) {
    return { taken: [], backOnSushi: true };
  }
  log("info", stepLine(step));
  await game.click(BONUS_TAB, SUSHI_CLICK_OPTIONS);
  const opened = await game.waitFor(
    { sushiTab: STATION_TABS.sushiTab },
    { timeoutMs: 2000 }
  );
  let taken: readonly KnowledgeLevels[] = [];
  if (opened.sushiTab.length === 0) {
    log(
      "warn",
      "Knowledge tab — the BONUS tab did not open (the SUSHI tab label stayed active); the levels wait for the next Cycle"
    );
  } else {
    const looks = Math.ceil(KNOWLEDGE_WAIT_MS / KNOWLEDGE_POLL_MS) + 1;
    let cleared = false;
    for (let i = 0; i < looks; i++) {
      token.throwIfCancelled();
      if ((await game.look(LEVEL_UP_BADGE)).length === 0) {
        cleared = true;
        break;
      }
      if (i < looks - 1) {
        await pause(KNOWLEDGE_POLL_MS);
      }
    }
    if (cleared) {
      taken = run.pending;
    } else {
      log(
        "warn",
        `Knowledge tab — "LEVEL UP" badges still showed after ${KNOWLEDGE_WAIT_MS / 1000} s; no level counted as taken`
      );
    }
  }

  for (let i = 0; i < SUSHI_TAB_LOOKS; i++) {
    token.throwIfCancelled();
    const tab = await onSushiTab(game);
    if (tab === true) {
      return { taken, backOnSushi: true };
    }
    if (i === 0 || tab !== null) {
      await game.click(tab ?? SUSHI_TAB, SUSHI_CLICK_OPTIONS);
    }
    await pause(KNOWLEDGE_POLL_MS);
  }
  log(
    "error",
    "stop — the SUSHI tab did not come back after the Knowledge tab"
  );
  return { taken, backOnSushi: false };
};

export type KnowledgeAfterPark = Omit<KnowledgeTabRun, "pending"> & {
  /** The bank Auto counts from: the Save's, or the one it left when newer. */
  bank: KnowledgeBank;
  /** EXP of Auto's own Creations since `bank`, per 0-based Tier. */
  extraExp: readonly number[];
  /** The last Board read matched its Prediction: no Wind chain is moving. */
  settled: boolean;
};

/**
 * Auto's Knowledge step after the park (#251): the levels pending, taken on
 * the Knowledge tab when the Board is settled; returns the bank after it.
 */
export const knowledgeAfterPark = async (
  run: KnowledgeAfterPark
): Promise<KnowledgeTabResult & { bank: KnowledgeBank }> => {
  const pending = pendingKnowledge(run.bank, run.extraExp);
  if (pending.length > 0 && !run.settled) {
    run.log(
      "info",
      `Knowledge tab waits — the last Board read did not match its Prediction, and Wind chains only advance on the SUSHI tab; ${pending.length} Tier${pending.length === 1 ? "" : "s"} keep their EXP for the next Cycle`
    );
  }
  const result =
    pending.length > 0 && run.settled
      ? await takeKnowledgeLevels({ ...run, pending })
      : { taken: [], backOnSushi: true };
  return {
    ...result,
    bank: levelsTaken(run.bank, run.extraExp, result.taken.length > 0),
  };
};
