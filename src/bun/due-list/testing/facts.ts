// A request to the Due list's worker for the Sample Save, for tests.
import sampleSave from "../../../../docs/game-data/sample-save.json";
import type { AppState } from "../../../types/scripts";
import type { AutoFacts } from "../entry";
import type { ListRequest } from "../work-out";

/** When the app got the Save of `saveText`. */
export const RECEIVED = 1_800_000_000_000;
/** Seconds of the Save to the daily reset. */
export const TO_RESET = 5 * 3600;

/** The Sample Save as the view sends it, with keys of its `data` changed. */
export const saveText = (data: Record<string, unknown> = {}): string =>
  JSON.stringify({
    ...sampleSave,
    lastUpdated: RECEIVED,
    data: {
      ...sampleSave.data,
      TimeAway: JSON.stringify({
        GlobalTime: RECEIVED / 1000 - 7 * 3600,
        ShopRestock: TO_RESET,
      }),
      ...data,
    },
  });

/** The parts of the main state that due rules read, with nothing seen yet. */
export const stateWith = (state: Partial<AppState> = {}): AppState =>
  ({
    alchemyParticleUpgrades: null,
    alchemyPricesOff: [],
    constructionJewelCogs: null,
    constructionTrimmedSlots: null,
    constructionAuto: null,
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
    ...state,
  }) as AppState;

export const CONSTRUCTION = "world3.construction.construction";
export const SUSHI = "world7.sushiStation.sushi";
export const RESEARCH = "world7.research.research";
export const MINEHEAD = "world7.minehead.minehead";

export const autoOn = (settings?: unknown): AutoFacts => ({
  isOn: true,
  args: ["auto", settings],
  otherModes: [],
});

export const listRequest = (given: Partial<ListRequest> = {}): ListRequest => ({
  ask: "list",
  text: saveText(),
  receivedAt: RECEIVED,
  now: RECEIVED + 60_000,
  state: stateWith(),
  autos: {},
  lastDoneAt: {},
  plans: {},
  ...given,
});
