import type { StateChanged } from "../shared/rpc-schema";
import type { AppState } from "../types/scripts";
import { getViewRpc } from "./main-window";

const state: AppState = {
  dueList: { kind: "noSave" },
  dailyAuto: {
    isOn: false,
    problem: null,
    plan: "off",
    isDayKnown: false,
    canRunNow: false,
    steps: [],
    shorts: [],
    gapMinutes: 15,
    nextVisit: null,
  },
  queue: {
    engineState: "idle",
    runningItem: null,
    queue: [],
  },
  queueNote: null,
  freeze: { activity: null, isRestartOn: false, notices: [] },
  backendStatus: {
    status: "connecting",
    error: null,
  },
  weeklyBattle: {
    data: null,
    fetchedAt: null,
  },
  bossFarmer: {
    iteration: 0,
    total: 0,
    running: false,
    avgIterationMs: 0,
    estimatedRemainingMs: 0,
  },
  w6BossFarmer: {
    running: false,
    phase: "idle",
    iteration: 0,
    total: 0,
  },
  collectTraps: {
    endsAt: null,
  },
  placeTraps: {
    current: null,
  },
  devServer: {
    port: null,
    armed: false,
  },
  scriptConfigs: {},
  sushiAuto: null,
  sushiLeft: null,
  alchemyParticleUpgrades: null,
  alchemyPricesOff: [],
  alchemyAuto: null,
  constructionJewelCogs: null,
  constructionTrimmedSlots: null,
  constructionBoard: null,
  constructionAuto: null,
  constructionHunt: null,
  researchTrip: { rolls: null, notSeen: [], found: [] },
  researchRate: null,
  researchAdditive: null,
  researchHiddenPoints: null,
  researchAuto: null,
  minehead: {
    unfinished: null,
    buyingStoppedAt: null,
    measured: null,
    triesSeen: null,
    unread: null,
    boughtOn: null,
  },
  mineheadAuto: null,
};

export function setState<K extends keyof AppState>(
  key: K,
  value: AppState[K]
): void {
  state[key] = value;
  getViewRpc()?.send.stateChanged({ key, value } as StateChanged);
}

export function getState<K extends keyof AppState>(key: K): AppState[K] {
  return state[key];
}

/** All of it, for a worker: it is copied on the way there. */
export function getAppState(): AppState {
  return state;
}
