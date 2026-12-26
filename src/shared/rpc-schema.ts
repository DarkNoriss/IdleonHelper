// The one typed contract between the Bun main process and the view.
//
// Types only: the Bun side imports it for BrowserView.defineRPC and the view
// imports it with `import type` for Electroview.defineRPC, so a mismatched
// call or handler fails the typecheck instead of at runtime.
//
// Directions:
// - bun.requests: handled by Bun, called by the view (rpc.request.*).
// - bun.messages: sent by the view (rpc.send.*), fire-and-forget.
// - webview.messages: pushed by Bun, received with onMessage in the view.

import type { RPCSchema } from "electrobun/rpc";
import type { LogEntry } from "../types/logs";
import type { AppState, ScriptMap, WeeklyBattleData } from "../types/scripts";
import type {
  AlchemyCycleSummary,
  AlchemySession,
} from "./alchemy/cycle-summary";
import type {
  ConstructionCycleSummary,
  ConstructionSession,
} from "./construction/cycle-summary";
import type { MineheadCycleLine } from "./minehead/cycle-summary";
import type { ResearchCycleLine } from "./research/cycle-summary";
import type { SessionInfo, SummaryAdded } from "./sessions";
import type { CycleSummary, CycleSummaryAdded } from "./sushi/cycle-summary";

/** One queue enqueue, with the args correlated to the script id. */
export type EnqueueParams = {
  [K in keyof ScriptMap]: { id: K; args: ScriptMap[K]["args"] };
}[keyof ScriptMap];

/** One app-state change; filtering by `key` narrows `value`. */
export type StateChanged = {
  [K in keyof AppState]: { key: K; value: AppState[K] };
}[keyof AppState];

export type SignInResult =
  | { ok: true; idToken: string }
  | { ok: false; code: string; message: string };

export type AwaitingConsent = {
  userCode: string;
  verificationUrl: string;
  expiresAt: number;
};

/**
 * One new Save for the main process's Save holder (ADR 0007): the raw-json
 * store's string, or null when the view's Save was cleared.
 */
export type SaveChanged = { json: string | null; fromCache: boolean };

export type AppRPC = {
  bun: RPCSchema<{
    requests: {
      stateGet: {
        params: { key: keyof AppState };
        response: AppState[keyof AppState];
      };
      queueEnqueue: { params: EnqueueParams; response: { itemId: string } };
      queueRemove: { params: { itemId: string }; response: void };
      /** New args for a Queue item (Auto's settings, ADR 0012); false when it is
       *  gone, or has only its last Run to come (#753). */
      queueUpdateArgs: {
        params: { itemId: string; args: unknown[] };
        response: boolean;
      };
      /** Ends an Auto without cutting its Run off: one last Run with these args
       *  comes right after it (#753); false when the item is gone. */
      queueLastRun: {
        params: { itemId: string; args: unknown[] };
        response: boolean;
      };
      queueClear: { params: void; response: void };
      /** Stops the Run in progress and starts none until the resume (#722). */
      queuePause: { params: void; response: void };
      queueResume: { params: void; response: void };
      /** The player closed a notice about a frozen game (#480). */
      freezeNoticeClose: { params: { id: string }; response: void };
      /** A Blocked Queue's look at the game, now instead of later (#480). */
      freezeLookNow: { params: void; response: void };
      /** The next try of the Game restart, now instead of later (#480). */
      freezeTryNow: { params: void; response: void };
      /** A Blocked Queue goes on with the character in play, whoever it is (#461). */
      freezeGoOn: { params: void; response: void };
      /** The player turned "restart a frozen game" on or off (#480, #482). */
      freezeRestartSwitch: { params: { on: boolean }; response: void };
      weeklyBattleFetch: { params: void; response: WeeklyBattleData };
      logsGet: { params: void; response: LogEntry[] };
      scriptConfigsPublish: {
        params: { scriptId: string; args: unknown[] };
        response: void;
      };
      /** What the player set for an Auto, on or off (#674). */
      autoSettingsPublish: {
        params: { scriptId: string; settings: Record<string, unknown> };
        response: void;
      };
      /** The player turned the Daily Auto on or off (#675). */
      dailyAutoSwitch: { params: { on: boolean }; response: void };
      /** The switch of one entry of the Due list (#675). */
      dailyEntrySwitch: {
        params: { entryId: string; on: boolean };
        response: void;
      };
      /** The shortest gap between two visits for short entries (#676). */
      dailyGapSet: { params: { minutes: number }; response: void };
      /** What is left of today's Daily plan, now (#675). */
      dailyRunNow: { params: void; response: void };
      appIsDev: { params: void; response: boolean };
      authSignIn: { params: void; response: SignInResult };
      authCancel: { params: void; response: { ok: true } };
      /** Auto sessions kept on disk, newest first (#250). */
      sushiSessionsList: { params: void; response: SessionInfo[] };
      /** One Auto session's Cycle summaries in order; empty when unknown. */
      sushiSessionRead: {
        params: { sessionId: string };
        response: CycleSummary[];
      };
      /** The last Research Cycles kept on disk, newest first (#420). */
      researchCyclesList: { params: void; response: ResearchCycleLine[] };
      /** The last Minehead Cycles kept on disk, newest first (#572). */
      mineheadCyclesList: { params: void; response: MineheadCycleLine[] };
      /** The last Construction Cycles kept on disk, by session (#522). */
      constructionCyclesList: {
        params: void;
        response: ConstructionSession[];
      };
      /** The last Alchemy Cycles kept on disk, by session (#709). */
      alchemyCyclesList: { params: void; response: AlchemySession[] };
    };
    messages: {
      windowMinimize: void;
      windowToggleMaximize: void;
      windowClose: void;
      saveChanged: SaveChanged;
    };
  }>;
  webview: RPCSchema<{
    requests: {};
    messages: {
      stateChanged: StateChanged;
      logAppended: LogEntry;
      authAwaitingConsent: AwaitingConsent;
      /** A Cycle summary as Auto's Cycle ends (#250). */
      sushiCycleSummary: CycleSummaryAdded;
      /** A Research Cycle as it ends (#420). */
      researchCycleAdded: ResearchCycleLine;
      /** A Minehead Cycle as it ends (#572). */
      mineheadCycleAdded: MineheadCycleLine;
      /** A Construction Cycle as it ends (#522). */
      constructionCycleAdded: SummaryAdded<ConstructionCycleSummary>;
      /** An Alchemy Cycle as it ends (#709). */
      alchemyCycleAdded: SummaryAdded<AlchemyCycleSummary>;
    };
  }>;
};
