import type {
  AlchemyPart,
  NextRun as AlchemyNextRun,
} from "@/shared/alchemy/due";
import type { AlchemySettings } from "@/shared/alchemy/settings";
import type { ConstructionJob, NextRun } from "@/shared/construction/due";
import type { CogBoardGoal } from "@/shared/construction/goal";
import type { HuntReason } from "@/shared/construction/hunt";
import type { KeptBoard } from "@/shared/construction/kept-board";
import type { ConstructionSettings } from "@/shared/construction/settings";
import type { Total } from "@/shared/construction/totals";
import type { ListedCog } from "@/shared/construction/trash-list";
import type { DailyAutoState } from "@/shared/daily-auto";
import type { DueListState } from "@/shared/due-list";
import type { FreezeState } from "@/shared/freeze";
import type {
  MineheadJob,
  MineheadSwitches,
  NextRun as MineheadNextLook,
  OnDay,
} from "@/shared/minehead/due";
import type { MineheadAccount } from "@/shared/minehead/rules";
import type { QueueNote } from "@/shared/queue-note";
import type {
  LastRuns,
  ResearchJob,
  ResearchSwitches,
} from "@/shared/research/due";
import type { LiveCycle } from "@/shared/sushi/live-cycle";
import type { HsvColor } from "./hsv";
import type { UpgraderStep } from "./upgrader";

/** The Sushi Station Script's modes: Auto (#241), the manual ones (#236, #239),
 *  and the two that only bring a left character home (#753): `home` by its
 *  button, `last` as the last Run of an Auto that is to stop at home. */
export type SushiMode =
  | "auto"
  | "merge"
  | "wind"
  | "park"
  | "upgrade"
  | "home"
  | "last";

/** The character that a Run of the Sushi Station left off its map, by the
 *  names of the maps: where it may stand, and where it belongs. */
export type SushiLeft = {
  on: string[];
  home: string;
  /** AUTO before the trip. */
  auto: "on" | "off";
  /** The way home follows it until then; epoch ms. */
  until: number;
};

/** What Auto ranks first: Progress, the highest Tier, or the Combo record. */
export type SushiPriority = "auto" | "push-tier" | "combo-record";

/**
 * Auto's settings (#237, #239, #240): the Advisor owns them, Auto and the
 * modes read them from the Run args. Each switch is on when unset; Priority
 * defaults to Auto and the reserve to 0.
 */
export type SushiSettings = {
  /** Let the script pick the Cook tier; off, Auto Cooks the player's own. */
  letScriptPickCookTier?: boolean;
  priority?: SushiPriority;
  /** Let Auto use Shakers. */
  letAutoUseShakers?: boolean;
  /** Let Auto set Fires: the Fire rule of ADR 0010 at each park. */
  letAutoSetFires?: boolean;
  /** Let Auto buy upgrades. */
  letAutoBuyUpgrades?: boolean;
  /** Bucks never spent on upgrades, in hours of bucks income (default 0). */
  reserveHours?: number;
  /**
   * The limited mode, for a PC the player also uses (#267; off by default):
   * the Cook tier stays within `cookRateBudget`, and each Cycle gives the
   * Game window back instead of staying in the station for the fuel.
   */
  limitGameWindow?: boolean;
  /** The limited mode's Cook rate budget in Cooks an hour (default 120). */
  cookRateBudget?: number;
};

/**
 * One level of one shop row for the `upgrade` mode's buy list: its position
 * in shop order and its upgrade id (a stale list whose id no longer sits at
 * that position is skipped).
 */
export type SushiUpgradeBuy = { position: number; id: number };

/** One level of one Grid square, for one Research Point: the square by its
 *  index, and the level the point brings it to. */
export type ResearchBuy = { square: number; level: number };

/** A place for each owned Grid shape, by number, as the screen's "Located at"
 *  has it. Only the dev command server passes one, for a live check (#415). */
export type GivenShapeLayout = { x: number; y: number }[];

/** The Research Script's modes with their args; `observations` makes one
 *  Observation trip, `lenses` places the Lenses once, `shapes` the Grid shapes,
 *  and `buy` buys the list it is given, in its order and nothing else. `auto` is
 *  Research Auto (#420): it does every job that is due and comes back. */
export type ResearchArgs =
  | ["observations" | "lenses"]
  | ["auto", ResearchSwitches?]
  | ["shapes", GivenShapeLayout?]
  | ["buy", readonly ResearchBuy[]];

/** A Building, by its index, and the level up to which its levels may be paid,
 *  one after another. */
export type BuildingLevel = { building: number; level: number };

/** The Construction Script's modes with their args. `buildings` pays the levels
 *  it is given and no others; without a list, those its plan pays.
 *  `flags` stands the Flags on the planned Cog slots.
 *  `trash` trashes the Surplus Cogs of the list the page showed.
 *  `board` lays the Cog board for a goal; the dev command server can give it a
 *  board to lay as it is. The last arg says that the Flags are the player's.
 *  `collect` takes the new Cogs, to the Spare places kept free.
 *  `auto` is Construction Auto (#522): it does every job that is due and comes
 *  back.
 *  `hunt` is the Cog hunt (#668), one round per Run. With its switch off it
 *  plays only when the player started it `byHand`. */
export type ConstructionArgs =
  | ["buildings", (readonly BuildingLevel[] | undefined)?]
  | ["flags"]
  | ["collect"]
  | ["auto", ConstructionSettings?]
  | ["hunt", ConstructionSettings?, "byHand"?]
  | ["trash", CogBoardGoal, readonly ListedCog[]]
  | ["board", CogBoardGoal, (KeptBoard | "untouched" | null)?, boolean?];

/** A total beside the Cog board that is not what the rules give. */
export type TotalOff = { total: Total; screen: number; rules: number };

/** How the last laying of the Cog board ended: with no total off it is laid. */
export type BoardLaying = {
  at: number;
  /** How many the Run made. */
  drags: number;
  off: TotalOff[];
};

/** Construction Auto as the page shows it (#522). */
export type ConstructionAutoState = {
  /** The Queue item's id. */
  sessionId: string;
  /** What it does now; null between two Runs. */
  running: ConstructionJob | "look" | "check" | null;
  /** Null while it runs, and after a stop. */
  next: NextRun | null;
  /** Why the last Run did not do all it came for; null when it did. */
  failure: string | null;
  /** The totals that were not those of the rules: no Cog is moved until it is
   *  started again. */
  formulaOff: TotalOff[] | null;
};

/** The Cog hunt as the page shows it (#668). */
export type ConstructionHuntState = {
  /** The Queue item's id. */
  sessionId: string;
  /** What it does now; null between two Runs. */
  running: "look" | "trash" | "board" | "collect" | null;
  /** When it comes back; null while it runs, and after a stop. */
  nextAt: number | null;
  /** Rounds in which something was done. */
  rounds: number;
  /** The rounds without gain, in a row. */
  withoutGain: number;
  /** Its first input; null before that. */
  startedAt: number | null;
  /** Why it collects no more; null while it still does. */
  closing: HuntReason | null;
  /** Null until it ended by itself. */
  ended: {
    at: number;
    kind: "done" | "notCleaned" | "doubt" | "notStarted";
    why: string;
  } | null;
};

/** The Jewel Cogs left today as the `collect` mode last saw it in the game. */
export type JewelCogsSeen = { left: number; seenAt: number };

/** A daily count as a Script last saw it in the game. */
export type CountSeen = { left: number; seenAt: number };

/** Alchemy (#685). Its mode is the first arg, then the page's settings as they
 *  are kept. `particles` uses the day's Particle upgrades, `bubbles` buys the
 *  normal upgrades, `posts` raises full Sigils and moves the characters,
 *  `liquids` puts liquid into Cap and Rate,
 *  `prisma` makes the Bubbles of the third arg, by `flatIndex`, Prisma
 *  bubbles, `vials` buys Vial levels,
 *  `cauldrons` spends the full bars, `coins` buys Pay 2 Win. `auto` is Alchemy
 *  Auto (#709): it does every job that is due and comes back. The page never
 *  sends a limit as the third: `liquids` alone takes one, for a try in the
 *  game. */
export type AlchemyArgs = [
  (
    | "particles"
    | "bubbles"
    | "posts"
    | "liquids"
    | "prisma"
    | "vials"
    | "cauldrons"
    | "coins"
    | "auto"
  ),
  Partial<AlchemySettings>?,
  (readonly number[] | AlchemyLimits)?,
];
export type AlchemyLimits = {
  /** The most clicks on DECANT of the Run, the lost ones too. */
  mostClicks?: number;
};

/** A price in the game that is not the one worked out: nothing was bought on
 *  that Bubble. */
export type AlchemyPriceOff = {
  /** Its `flatIndex`. */
  bubble: number;
  shown: string;
  worked: string;
  at: number;
};

/** Alchemy Auto as the page shows it (#709). */
export type AlchemyAutoState = {
  /** The Queue item's id. */
  sessionId: string;
  /** What it does now; null between two Runs. */
  running: AlchemyPart | "look" | null;
  /** Null while it runs, and after a stop. */
  next: AlchemyNextRun | null;
  /** Why the last Run did not do all it came for; null when it did. */
  failure: string | null;
};

/** The total rate as last read on the Research screen. */
export type ResearchRate = {
  /** The character it was read with: its gear is a part of it. */
  character: number;
  perHour: number;
  /** The Research multiplier it shows. */
  multiplier: number;
  /** Epoch ms. */
  at: number;
};

/** The Research multiplier outside a plan, as a Run measured it (#415,
 *  ADR 0051). */
export type ResearchAdditive = {
  /** The character it was measured with: its gear is a part of it. */
  character: number;
  /** Percent points in the Additive part from outside a plan. */
  otherAdditive: number;
  /** Every other factor, multiplied. */
  otherFactors: number;
  /** Epoch ms. */
  at: number;
};

/** What an Observation trip saw in the game and a Save may not show yet.
 *  Times are epoch ms. */
export type ResearchTripState = {
  /** The rolls left on the panel; the next daily reset sets them anew. */
  rolls: { left: number; seenAt: number; until: number } | null;
  /** Sparkles that did not come into view: not tried again before `until`. */
  notSeen: { observation: number; until: number }[];
  found: number[];
};

/** Research Auto as the page shows it (#420). Times are epoch ms. */
export type ResearchAutoState = {
  /** The Queue item's id. */
  sessionId: string;
  /** What it does now; null between two Runs. */
  running: "look" | "check" | "home" | ResearchJob | null;
  /** When it looks at the Save again; null while it runs. */
  nextLookAt: number | null;
  lastRuns: LastRuns | null;
  /** The rate on screen that was more than 1% off the formula. */
  formulaOff: { predicted: number; read: number } | null;
  /** While the rate is lower on purpose: since when, and what it was. */
  investment: { since: number; perHour: number } | null;
  /** When the session's first forecast has it: days from its first plan. */
  forecast: {
    at: number;
    rateBack: number | null;
    totalAhead: number | null;
  } | null;
  /** The map the character was taken from, by a Run that did not bring it
   *  back. */
  leftFrom: number | null;
  /** What went wrong in the last Run; null when nothing did. */
  failure: string | null;
};

/** Research Points on screen that the Save does not explain (#420). */
export type ResearchHiddenPoints = { character: number; points: number };

/** One level of one Minehead upgrade (by index), and what the plan says it
 *  costs. */
export type MineheadBuy = { upgrade: number; level: number; cost: number };

/** The Minehead Script's modes with their args. `auto` is Minehead Auto with
 *  its switches, all on when left out. `finish` plays an unfinished
 *  game to its end and nothing more, `play` all daily tries. `buy` takes the
 *  list the page showed when its button was pressed, and buys that and nothing
 *  else. */
export type MineheadArgs =
  | ["auto", MineheadSwitches?]
  | ["finish"]
  | ["play"]
  | ["buy", MineheadBuy[]];

/** An unfinished game as the app last saw it. What only a look for one saw is
 *  null but for the time. */
export type UnfinishedMineheadGame = {
  hp: number | null;
  lives: number | null;
  /** From 1, counted since the app first played in it. */
  turn: number | null;
  /** Epoch ms. */
  seenAt: number;
  /** The app pressed its START. With playing switched off any other is left to
   *  the player. */
  byApp: boolean;
};

/** What the game showed on its tabs and no Save holds (ADR 0074). */
export type MineheadMeasured = {
  /** Epoch ms. */
  seenAt: number;
  /** The character in play, by its index: all of it is dropped with another. */
  character: number;
  baseDamage: number;
  /** null when it did not read. */
  currencyPerHour: number | null;
  /** The server value in every HP from the 11th Opponent on; null before. */
  serverHp: number | null;
  /** The server value in every cost from the 11th upgrade on; null before a row
   *  of one was read. */
  serverCost: number | null;
  /** With what both numbers were seen, by the Save of then. */
  account: MineheadAccount;
};

/** The daily tries left on the Opponent tab. They stand until a newer Save
 *  shows them. */
export type MineheadTriesSeen = {
  left: number;
  /** Epoch ms. */
  seenAt: number;
  /** The game's clock in the last Save of then, in seconds. */
  saveClock: number | null;
};

/** The numbers of the tabs that the last Runs could not read, so that they
 *  started no game. */
export type MineheadUnread = {
  /** By its name: in how many Runs in a row. */
  runs: Readonly<Record<string, number>>;
  /** Of the last such Run, epoch ms. */
  at: number;
  /** The next daily reset then, by the game's clock in ms; null when the Save
   *  did not say. */
  reset: number | null;
};

/** Minehead as the app knows it beside the Save. */
export type MineheadState = {
  /** null when none stands, as far as the app has seen. */
  unfinished: UnfinishedMineheadGame | null;
  /** Since when nothing is bought because the Hits did not fit the rules
   *  (ADR 0074); epoch ms. Kept over a restart of the app. */
  buyingStoppedAt: number | null;
  /** Kept over a restart of the app, as are the tries. */
  measured: MineheadMeasured | null;
  triesSeen: MineheadTriesSeen | null;
  /** null once every number read. */
  unread: MineheadUnread | null;
  /** The last trip of Minehead Auto made only to buy, with playing switched
   *  off: there is one a day. */
  boughtOn: OnDay | null;
};

/** What Minehead Auto does now, and what it said last (#572). */
export type MineheadAutoState = {
  /** The Queue item's id: one Minehead session each. */
  sessionId: string;
  /** null between its Runs. */
  running: "look" | "plan" | MineheadJob | "home" | null;
  /** The Minehead game it plays now in this Run, from 1; 0 before the first. */
  game: number;
  /** When it looks at the Save again, and why then; null while it runs. */
  nextLook: MineheadNextLook | null;
  /** What the last Run found or did; null before the first. */
  said: string | null;
  /** What went wrong in the last Run; null when nothing did. */
  failure: string | null;
};

export type WeeklyBattleStep = {
  stepName: string;
  steps: number[];
  rawSteps: string[];
};

export type WeeklyBattleInfo = {
  dateFrom: string;
  dateTo: string;
  bossName: string;
  steps: WeeklyBattleStep[];
};

export type WeeklyBattleData = {
  fetchedAt: string;
  info: WeeklyBattleInfo;
};

export type ScriptMap = {
  "world6.farming.beanTradingGetTickets": { args: []; result: undefined };
  "world6.farming.beanTradingTradeCrops": { args: []; result: undefined };
  "world6.farming.farmingCollectCrops": { args: [number]; result: undefined };
  "world6.farming.farmingCollectCropsDebug": { args: []; result: undefined };
  "world6.summoning.startAutobattler": { args: []; result: undefined };
  "world6.summoning.startEndlessAutobattler": { args: []; result: undefined };
  "world6.summoning.debugBoardRange": { args: []; result: undefined };
  "world6.summoning.debugBoardImage": { args: []; result: undefined };
  "world6.bossFarmer.run": {
    args: [number | null, boolean, number];
    result: undefined;
  };
  "world7.sushiStation.sushi": {
    args: [SushiMode, SushiSettings?, SushiUpgradeBuy[]?];
    result: undefined;
  };
  "world7.minehead.minehead": { args: MineheadArgs; result: undefined };
  "world7.research.research": { args: ResearchArgs; result: undefined };
  "world3.construction.construction": {
    args: ConstructionArgs;
    result: undefined;
  };
  "world3.trapping.collectTraps": { args: [string]; result: undefined };
  "world3.trapping.placeTraps": {
    args: [string, string, string];
    result: undefined;
  };
  "world2.alchemy.alchemy": { args: AlchemyArgs; result: undefined };
  "world2.weeklyBattle.run": { args: [number[]]; result: undefined };
  "general.storeItems.run": { args: []; result: undefined };
  "general.candy.run": { args: [string]; result: undefined };
  "general.cardPresets.apply": { args: [number]; result: undefined };
  "general.cardPresets.select": { args: [number]; result: undefined };
  "general.bossFarmer.run": { args: [number]; result: undefined };
  "general.gemBossFarmer.run": { args: [number]; result: undefined };
  "general.cloudsave.run": { args: []; result: undefined };
  "general.closeAndCloudsave": { args: []; result: undefined };
  "general.debug.findAttackSkill": { args: [string]; result: undefined };
  "general.debug.captureHsvScreen": {
    args: [HsvColor, HsvColor];
    result: undefined;
  };
  "general.debug.findCloudsaveCoords": { args: []; result: undefined };
  "classSpecific.compass.run": {
    args: [UpgraderStep[]];
    result: undefined;
  };
  "classSpecific.compass.discover": {
    args: [string];
    result: undefined;
  };
  "classSpecific.compass.discoverAll": {
    args: [];
    result: undefined;
  };
  "classSpecific.compass.minorDebug": {
    args: [string];
    result: undefined;
  };
  "classSpecific.compass.calibrate": {
    args: [];
    result: undefined;
  };
  "classSpecific.compass.stressTestNav": {
    args: [];
    result: undefined;
  };
  "classSpecific.tesseract.runUpgrader": {
    args: [UpgraderStep[], boolean];
    result: undefined;
  };
  "classSpecific.grimoire.runUpgrader": {
    args: [UpgraderStep[], boolean];
    result: undefined;
  };
};

export type BossFarmerState = {
  iteration: number;
  total: number;
  running: boolean;
  avgIterationMs: number;
  estimatedRemainingMs: number;
};

export type W6BossFarmerPhase =
  | "idle"
  | "preparing"
  | "entering"
  | "fighting"
  | "exiting";

export type W6BossFarmerState = {
  running: boolean;
  phase: W6BossFarmerPhase;
  iteration: number;
  total: number;
};

export type ConnectionStatus = "connecting" | "connected" | "error";

export type EngineState = "idle" | "running" | "paused";

export type QueueItemStatus = "queued" | "running";

export type QueueItem = {
  itemId: string;
  scriptId: keyof ScriptMap;
  scriptName: string;
  args: unknown[];
  enqueuedAt: number;
  nextRunAt: number;
  recurring: boolean;
  intervalMs?: number;
  status: QueueItemStatus;
  lastError?: string;
  /** Brought back at an app start: it does not run before a Save that the game
   *  wrote after that (#673). */
  waitsForSave?: true;
};

export type QueueSnapshot = {
  engineState: EngineState;
  runningItem: QueueItem | null;
  queue: QueueItem[];
};

export type AppState = {
  /** What there is to do in the game now and next (#674). */
  dueList: DueListState;
  /** The Daily Auto and how the steps of the Game day went (#675). */
  dailyAuto: DailyAutoState;
  queue: QueueSnapshot;
  /** What is wrong with bringing the Autos back at an app start (#673). */
  queueNote: QueueNote | null;
  /** What the app says about a frozen game, beside the Queue (#480). */
  freeze: FreezeState;
  backendStatus: {
    status: ConnectionStatus;
    error: string | null;
  };
  weeklyBattle: {
    data: WeeklyBattleData | null;
    fetchedAt: string | null;
  };
  bossFarmer: BossFarmerState;
  w6BossFarmer: W6BossFarmerState;
  collectTraps: { endsAt: number | null };
  placeTraps: { current: number | null };
  devServer: {
    port: number | null;
    armed: boolean;
  };
  scriptConfigs: Record<string, unknown[]>;
  /** Auto's Live Cycle (#278): the Cycle it plays or just ended; null until one starts. */
  sushiAuto: LiveCycle | null;
  /** null while no character is left off its map. */
  sushiLeft: SushiLeft | null;
  /** null before a Run has seen it. */
  alchemyParticleUpgrades: CountSeen | null;
  /** Those of the last Run that spent. */
  alchemyPricesOff: AlchemyPriceOff[];
  /** null until Alchemy Auto was started. */
  alchemyAuto: AlchemyAutoState | null;
  constructionJewelCogs: JewelCogsSeen | null;
  /** As counted on the Buildings tab; null before a Run has seen it. */
  constructionTrimmedSlots: number | null;
  constructionBoard: BoardLaying | null;
  constructionAuto: ConstructionAutoState | null;
  /** null until a Cog hunt was started. */
  constructionHunt: ConstructionHuntState | null;
  researchTrip: ResearchTripState;
  /** null until a Run has read it. */
  researchRate: ResearchRate | null;
  /** null until a Run has measured it, and again once the screen contradicts
   *  it. */
  researchAdditive: ResearchAdditive | null;
  /** null until the screen has shown the Research Points. */
  researchHiddenPoints: ResearchHiddenPoints | null;
  /** null until Research Auto was started. */
  researchAuto: ResearchAutoState | null;
  minehead: MineheadState;
  /** null until Minehead Auto was started. */
  mineheadAuto: MineheadAutoState | null;
};
