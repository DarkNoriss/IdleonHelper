/**
 * Auto's next steps (#240): one pure function turns a Board (from the Save or
 * a read), the Save's station, the settings and the formulas into the steps
 * of a Cycle in order (buy, Slot layout, Fires, Cook tier, Cook or wait for
 * fuel, Burst, Shakers, park, sleep), each with its reason. Auto logs these
 * strings (`stepLine`); the Advisor renders them. A step a setting turns off
 * carries `youDoThis`.
 *
 * The Knowledge tab (#251) comes after the park when a level is pending.
 * The hold shows in the Burst step: the Fill hold with Heat of the East Wind
 * (#261, ADR 0015: "Fill hold: N of M Slots", then "Burst on the full
 * Board"), the Record hold without it (#252: "Record hold: N of M Slots",
 * "Burst for a Combo record"); the Shakers step goes before a held Burst.
 * A Fill hold's held Burst is followed by the Consolidation (#275, ADR 0019).
 * The Cook tier with the Wind is `c* - k` within the Cook rate budget.
 * #241 reads `nextCycleMinutes` for the Queue.
 *
 * @see docs/game-data/sushi-station.md
 */
import {
  SUSHI_UPGRADE,
  upgLvReq,
  upgradeOwned,
} from "@/parsers/sushi-station-formulas";
import type { SushiSettings } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import { CLOUD_WRITE_INTERVAL_MS } from "../save-lag";
import { arrangementText, pickArrangement } from "./arrange";
import {
  type Board,
  boardFromSave,
  contextFromSave,
  POSITIONS,
  type Position,
  TOP_TIER,
} from "./board";
import { consolidation } from "./consolidation";
import type { CycleSummary } from "./cycle-summary";
import {
  burstHold,
  fillHoldOnly,
  type BurstMode,
  burstPriority,
  COMBO_RECORD_STAT,
  comboRecordTerm,
  cookedFull,
  holdName,
  isHeld,
} from "./hold";
import {
  type KnowledgeLevels,
  knowledgeBank,
  knowledgeTerm,
  pendingKnowledge,
} from "./knowledge";
import {
  type CycleHistory,
  fireModelFromSave,
  knowledgeRateFromSave,
} from "./knowledge-rate";
import {
  autoCookTier,
  bottleneck,
  cookTierOnBar,
  cookTierReason,
  cookTierText,
  describeBottleneck,
  emptySlots,
  FIRE,
  type FirePlan,
  fireName,
  fireRule,
  fuelCost,
  fuelGen,
  HOLD_WAKE_CAP_SHARE,
  NEXT_CYCLE_MAX_MINUTES,
  NEXT_CYCLE_MIN_MINUTES,
  objectiveFor,
  parkedLayout,
  progressPerHour,
} from "./optimizer";
import { type Budget, DEFAULT_BUDGET, plan } from "./planner";
import { settingOn, withCookRateBudget } from "./settings";
import {
  SHAKER_KINDS,
  SHAKER_STAT,
  type ShakerInputs,
  type ShakerUse,
  saffronAfterPark,
  shakerFuel,
  shakerFuelOf,
  shakerName,
  shakersAfterBursts,
  shakersOwned,
} from "./shakers";
import {
  hotColumnsOf,
  layoutFires,
  planSlotLayout,
  type SlotLayoutPlan,
} from "./slot-layout";
import { upgradeTerms } from "./upgrade-terms";
import {
  decideUpgrade,
  MUST_HAVE_IDS,
  planShopping,
  positionOf,
  reserveOf,
  type Shop,
  type ShopDecision,
  type ShopOptions,
  metricsOf,
  savedBestCombo,
  shopFromSave,
  type UpgradePick,
  upgradeNameOn,
} from "./upgrades";
import { plural } from "./words";

export type NextStepKind =
  | "buy"
  | "slots"
  | "fires"
  | "cook-tier"
  | "cook"
  | "burst"
  | "consolidation"
  | "shakers"
  | "park"
  | "saffron"
  | "knowledge"
  | "sleep";

/**
 * Where an answer comes from: `save` from the Save alone; `board read` means
 * Auto refreshes it from the screen at run time (the Advisor shows it as of
 * the Save's age).
 */
export type AnswerSource = "save" | "board read";

export type NextStep = {
  readonly kind: NextStepKind;
  /** What Auto does, e.g. "Cook Tier 36 into 6 empty Slots". */
  readonly decision: string;
  /** Why, in the words of Auto's log (the Advisor puts "because" before it). */
  readonly reason: string;
  /** A setting turns this step off: the player does it. */
  readonly youDoThis: boolean;
  readonly sources: readonly AnswerSource[];
};

/** A step as Auto's one log line per decision says it (after `sushi-auto: `). */
export const stepLine = (step: NextStep): string =>
  `${step.decision} — ${step.reason}`;

// The Cycle timing lives with the Cook tier pick, which counts held Cycles (#262).
export { HOLD_WAKE_CAP_SHARE, NEXT_CYCLE_MAX_MINUTES, NEXT_CYCLE_MIN_MINUTES };

export type NextStepsInput = {
  readonly station: SushiStationData;
  /** The Board: from a read, else the Save's. */
  readonly board?: Board;
  /** Fuel: from the screen, else the Save's. */
  readonly fuel?: number;
  /** Upgrade levels by id with Auto's confirmed purchases laid over; else the Save's. */
  readonly levels?: readonly number[];
  readonly settings?: SushiSettings;
  readonly budget?: Budget;
  /** Auto's recent Cycle summaries: the Knowledge rate's Creations (#253); else from Cooks. */
  readonly cycles?: CycleHistory;
  /** Knowledge EXP per 0-based Tier earned since the Save (Auto's own Creations). */
  readonly knowledgeExp?: readonly number[];
  /** The best Combo with Auto's overlay (#252); else the Save's `Sushi[4][8]`. */
  readonly bestCombo?: number;
  /**
   * The Cook tier the fuel bar shows, when Auto saw or set it on screen more
   * recently than the Save (#264); else the Save's `Sushi[4][4]`.
   */
  readonly cookTierOnBar?: number;
};

export type NextSteps = {
  readonly steps: readonly NextStep[];
  /** The levels the buy step buys, in order (the `upgrade` mode's buy list). */
  readonly picks: readonly UpgradePick[];
  /** When the next Cycle is worth running (the sleep step). */
  readonly nextCycleMinutes: number;
  /** The Board the steps start from. */
  readonly now: Board;
  /** The Board after the steps: Slot layout, Fires, Burst and park. */
  readonly parked: Board;
  /** Positions whose Slot, Plate or sushi differ between `now` and `parked`. */
  readonly changed: readonly number[];
};

type SushiDoc = readonly (readonly unknown[] | undefined)[];

const numbers = (value: readonly unknown[] | undefined): number[] =>
  (value ?? []).map((v) => Number(v) || 0);

const docOf = (station: SushiStationData): SushiDoc =>
  (Array.isArray(station.rawSushiData) ? station.rawSushiData : []) as SushiDoc;

/**
 * The budget of the Advisor's Arrangement pick (#272): narrower than the
 * one Auto picks with (`HOLD_BUDGET`), so the next steps stay quick. The
 * Cooks' Tiers are read, never predicted, so Auto picks again on the full
 * Board as read; the Advisor's pick is a preview.
 */
export const ADVISOR_ARRANGE_BUDGET: Budget = { depth: 8, width: 2 };

/** The Board as the Save holds it (`Sushi[0]`, `[1]`, `[3]`). */
export const saveBoard = (station: SushiStationData): Board => {
  const sushi = docOf(station);
  return boardFromSave({
    tiers: (sushi[0] ?? []).map((v) => (v === null ? -1 : Number(v))),
    plates: (sushi[1] ?? []).map((v) => (v === null ? -1 : Number(v))),
    fires: numbers(sushi[3]),
  });
};

/** The Cook tier on the fuel bar (`Sushi[4][4]`, 1-based). */
export const savedCookTier = (station: SushiStationData): number =>
  cookTierOnBar(Number(docOf(station)[4]?.[4] ?? 0));

/** What the last Auto Cycles saw on screen that the Save may not show yet. */
export type SeenByRun = {
  /** The best Combo: the Save's, or a higher one Auto made. */
  readonly bestCombo: number;
  /** The Cook tier the fuel bar shows: the last Cycle's, or the Save's. */
  readonly cookTierOnBar: number;
};

/**
 * The best Combo and the fuel bar's Cook tier as the view should show them
 * (#264), the way Auto's own memory keeps them: the record only rises, so the
 * highest a Cycle summary holds counts at once; the last Cycle's fuel bar
 * wins until a Save shows it, or until a Save received more than a
 * cloud-write interval after that Cycle ended still disagrees (the player
 * may have changed it since). `receivedAt`: when the Save reached the view,
 * null when unknown (the Save then wins for the bar).
 */
export const seenByRun = (
  station: SushiStationData,
  history: CycleHistory | undefined,
  receivedAt: number | null
): SeenByRun => {
  const summaries = history?.summaries ?? [];
  const saved = savedCookTier(station);
  let bestCombo = savedBestCombo(station);
  let last: CycleSummary | null = null;
  for (const s of summaries) {
    bestCombo = Math.max(bestCombo, s.bestComboAfter);
    if (s.cookTier != null && (last === null || s.end > last.end)) {
      last = s;
    }
  }
  const bar = last?.cookTier ?? null;
  const runWins =
    bar !== null &&
    last !== null &&
    receivedAt !== null &&
    receivedAt <= last.end + CLOUD_WRITE_INTERVAL_MS;
  return { bestCombo, cookTierOnBar: runWins ? bar : saved };
};

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

const amount = (n: number): string =>
  !Number.isFinite(n)
    ? String(n)
    : Math.abs(n) >= 1e6
      ? n.toExponential(2)
      : `${Math.round(n)}`;

const hoursText = (h: number): string =>
  !Number.isFinite(h)
    ? "never"
    : h * 60 < 1
      ? `${Math.max(0, Math.round(h * 3600))} s`
      : h < 1
        ? `${Math.round(h * 60)} min`
        : `${h.toFixed(1)} h`;

const columnsText = (columns: readonly number[]): string =>
  columns.length === 0
    ? "no column"
    : `column${columns.length === 1 ? "" : "s"} ${columns.map((c) => c + 1).join(", ")}`;

// ---------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------

export type NextUpgrade = {
  readonly pick: UpgradePick;
  /** Hours of bucks income until it fits above the reserve; 0 when it does now. */
  readonly affordableInHours: number;
  readonly reason: string;
};

/** Hours until `short` more bucks come in. */
const hoursFor = (short: number, bucksPerHour: number): number =>
  short <= 0 ? 0 : bucksPerHour > 0 ? short / bucksPerHour : Infinity;

/**
 * The upgrade a shopping decision leaves next, with its affordable-in time
 * after the reserve. `spent` is what the picks before it cost.
 */
const upgradeAfter = (
  shop: Shop,
  d: ShopDecision,
  reserve: number,
  spent = 0
): NextUpgrade | null => {
  const bph = metricsOf(shop).bucksPerHour(shop.levels);
  switch (d.kind) {
    case "buy":
      return { pick: d.pick, affordableInHours: 0, reason: d.reason };
    case "save":
      return {
        pick: d.pick,
        affordableInHours: hoursFor(d.short, bph),
        reason: d.reason,
      };
    case "wait":
      return d.next === null
        ? null
        : {
            pick: d.next,
            affordableInHours: hoursFor(
              d.next.cost - (shop.bucks - spent - reserve),
              bph
            ),
            reason: d.reason,
          };
  }
};

/**
 * The next upgrade (#219): the first unowned, unlocked Must-have, else the
 * optimizer's pick, with its affordable-in time after the reserve.
 */
export const nextUpgrade = (
  station: SushiStationData,
  options: {
    reserveHours?: number;
    levels?: readonly number[];
    cycles?: CycleHistory;
    bestCombo?: number;
  } = {}
): NextUpgrade | null => {
  const shop = shopFromSave(station, options.levels, options.bestCombo);
  const reserveHours = options.reserveHours ?? 0;
  const extraTerms = upgradeTerms(station, options.cycles);
  return upgradeAfter(
    shop,
    decideUpgrade(shop, { reserveHours, extraTerms }),
    reserveOf(shop, reserveHours)
  );
};

export type MustHaveRow = {
  readonly id: number;
  readonly name: string;
  readonly position: number;
  readonly state: "owned" | "unlocked" | "locked";
  /** The Research level the row needs. */
  readonly research: number;
  /**
   * The character (index) to switch to: set when some character who trained
   * Research lacks the level and another has it. The Save names no active
   * character, so this is the first who has it.
   */
  readonly switchTo?: number;
};

/** The Must-have upgrades in shop order, each owned, unlocked or locked by Research. */
export const mustHaveRows = (
  station: SushiStationData,
  levels: readonly number[] = station.upgradeLevels
): MustHaveRow[] =>
  MUST_HAVE_IDS.map((id): MustHaveRow => {
    const position = positionOf(id);
    const research = upgLvReq(position);
    const trained = station.researchByCharacter
      .map((level, character) => ({ level, character }))
      .filter((c) => c.level > 0);
    const has = trained.filter((c) => c.level >= research);
    const owned = upgradeOwned(levels, id);
    return {
      id,
      name: upgradeNameOn(station, id),
      position,
      research,
      state: owned ? "owned" : has.length === 0 ? "locked" : "unlocked",
      switchTo:
        !owned && has.length > 0 && has.length < trained.length
          ? has[0]!.character
          : undefined,
    };
  });

const buyStep = (
  shop: Shop,
  options: ShopOptions & { reserveHours: number },
  buying: boolean
): { step: NextStep; next: NextUpgrade | null; picks: UpgradePick[] } => {
  const { reserveHours } = options;
  const { picks, end } = planShopping(shop, options);
  const reserve = reserveOf(shop, reserveHours);
  const spent = picks.reduce((sum, p) => sum + p.cost, 0);
  const next = upgradeAfter(shop, end, reserve, spent);
  const youDoThis = !buying;
  const sources: AnswerSource[] = ["save"];
  const first = picks[0];
  if (first !== undefined) {
    return {
      step: {
        kind: "buy",
        decision:
          picks.length === 1
            ? `buy ${first.name} Lv ${first.level}`
            : `buy ${picks.length} levels, first ${first.name} Lv ${first.level}`,
        reason: decideUpgrade(shop, options).reason,
        youDoThis,
        sources,
      },
      next,
      picks,
    };
  }
  const when =
    next === null ? "" : `; affordable in ${hoursText(next.affordableInHours)}`;
  return {
    step: {
      kind: "buy",
      decision:
        end.kind === "save"
          ? `save for ${end.pick.name} Lv ${end.pick.level}`
          : "buy nothing yet",
      reason: `${end.reason}${when}`,
      youDoThis,
      sources,
    },
    next,
    picks,
  };
};

// ---------------------------------------------------------------------------
// The steps
// ---------------------------------------------------------------------------

/** The Knowledge tab step (#251, ADR 0013): null when no level is pending. */
export const knowledgeStep = (
  pending: readonly KnowledgeLevels[]
): NextStep | null => {
  if (pending.length === 0) {
    return null;
  }
  const total = pending.reduce((sum, k) => sum + k.levels, 0);
  return {
    kind: "knowledge",
    decision: `Open the Knowledge tab: ${plural(total, "level")} pending on Tier${
      pending.length === 1 ? "" : "s"
    } ${pending.map((k) => k.tier).join(", ")}`,
    reason: `banked Knowledge EXP becomes levels only while the BONUS tab is open: ${pending
      .map((k) => `Tier ${k.tier} +${k.levels}`)
      .join(", ")}`,
    youDoThis: false,
    sources: ["save"],
  };
};

/** The Board with its first `n` empty Slots (row-major) holding a Cook of `tier`. */
const cookedInto = (board: Board, tier: number, n: number): Board => {
  let left = n;
  return {
    ...board,
    positions: board.positions.map((p) => {
      if (left > 0 && p.kind === "slot" && p.sushi === null) {
        left--;
        return { ...p, sushi: tier };
      }
      return p;
    }),
  };
};

const sameSlot = (a: Position | undefined, b: Position | undefined) =>
  a?.kind === b?.kind &&
  (a?.kind !== "slot" ||
    (b?.kind === "slot" && a.plate === b.plate && a.sushi === b.sushi));

const changedBetween = (a: Board, b: Board): number[] => {
  const out: number[] = [];
  for (let at = 0; at < POSITIONS; at++) {
    if (!sameSlot(a.positions[at], b.positions[at])) {
      out.push(at);
    }
  }
  return out;
};

const PRIORITY_TEXT = {
  auto: "Priority Auto: the Merges worth the most Progress, Knowledge counted",
  "push-tier": "Priority Push tier: the highest Tier first, then Progress",
  "combo-record": "Priority Combo record: the highest Combo score first",
} as const;

/** Priority Auto's held Burst (ADR 0039). */
const HELD_AUTO_TEXT =
  "Priority Auto, held Burst: the highest Combo score first, then the Merges worth the most Progress, Knowledge counted";

/**
 * When a Fill hold's next Cycle comes (ADR 0015): the earlier of the fuel
 * covering every empty Slot at the Cook tier and the fuel at
 * `HOLD_WAKE_CAP_SHARE` of the cap. Minutes, before the 1-60 min clamp.
 */
export const fillHoldWait = (state: {
  readonly emptySlots: number;
  readonly cookTier: number;
  /** Fuel per Cook at the Cook tier. */
  readonly cost: number;
  readonly fuel: number;
  /** Fuel per hour. */
  readonly gen: number;
  readonly cap: number;
}): { minutes: number; why: string } => {
  const hoursTo = (target: number): number =>
    target > state.cap
      ? Infinity
      : state.gen > 0
        ? Math.max(0, target - state.fuel) / state.gen
        : Infinity;
  const all = hoursTo(state.emptySlots * state.cost);
  const share = hoursTo(HOLD_WAKE_CAP_SHARE * state.cap);
  const slots = plural(state.emptySlots, "empty Slot");
  return all <= share
    ? {
        minutes: all * 60,
        why: `fuel for the ${slots} (${plural(state.emptySlots, "Cook")} of Tier ${state.cookTier}) in ${hoursText(all)}: the Fill hold Bursts on the full Board`,
      }
    : {
        minutes: share * 60,
        why: `fuel at ${Math.round(HOLD_WAKE_CAP_SHARE * 100)}% of the cap in ${hoursText(share)}, before it covers the ${slots}: the Fill hold Cooks as the fuel comes, so none of it is wasted at the cap`,
      };
};

/** Auto's next steps over `input.board` (else the Save's Board). */
export const nextSteps = (input: NextStepsInput): NextSteps => {
  const settings = input.settings ?? {};
  // The Cook rate budget is the settings' (#267): every forecast below
  // builds its model from this station, so they count the same Cook tier.
  const station = withCookRateBudget(input.station, settings);
  const levels = input.levels ?? station.upgradeLevels;
  const sushi = docOf(station);
  const stats = numbers(sushi[4]);
  const now = input.board ?? saveBoard(station);
  const fuel = input.fuel ?? station.fuelCurrent;
  const reserveHours = settings.reserveHours ?? 0;
  const buying = settingOn(settings.letAutoBuyUpgrades);

  const knowledgeRate = knowledgeRateFromSave(station, input.cycles);
  // Bucks per hour carry the best Combo Auto made, before a Save shows it (#264).
  const shop = shopFromSave(station, levels, input.bestCombo);
  const buy = buyStep(
    shop,
    {
      reserveHours,
      extraTerms: upgradeTerms(station, input.cycles, knowledgeRate),
    },
    buying
  );
  const steps: NextStep[] = [buy.step];

  // When the next pick's bucks are there, if Auto buys.
  const bucksWait =
    buying && buy.next !== null
      ? {
          minutes: buy.next.affordableInHours * 60,
          why: `bucks for ${buy.next.pick.name} Lv ${buy.next.pick.level} ${
            buy.next.affordableInHours === 0
              ? "already there"
              : `in ${hoursText(buy.next.affordableInHours)}`
          }`,
        }
      : null;
  const sleep = (
    waits: readonly ({ minutes: number; why: string } | null)[],
    note = "",
    floor: number = NEXT_CYCLE_MIN_MINUTES
  ): NextSteps["nextCycleMinutes"] => {
    let best = {
      minutes: NEXT_CYCLE_MAX_MINUTES,
      why: `${NEXT_CYCLE_MAX_MINUTES} min at most`,
    };
    for (const w of waits) {
      if (w !== null && w.minutes < best.minutes) {
        best = w;
      }
    }
    // Under a minute with no floor (#267): to the second.
    const seconds =
      best.minutes < floor || best.minutes >= 1
        ? null
        : Math.max(0, Math.ceil(best.minutes * 60));
    const minutes =
      seconds !== null
        ? seconds / 60
        : Math.max(
            floor,
            Math.min(NEXT_CYCLE_MAX_MINUTES, Math.ceil(best.minutes))
          );
    steps.push({
      kind: "sleep",
      decision:
        seconds !== null ? `sleep ${seconds} s` : `sleep ${minutes} min`,
      reason: `the next useful action: ${best.why}${
        best.minutes < floor ? `, never under ${floor} min` : ""
      }${note}`,
      youDoThis: false,
      sources: ["save", "board read"],
    });
    return minutes;
  };

  if (!upgradeOwned(levels, SUSHI_UPGRADE.tierVision)) {
    const nextCycleMinutes = sleep(
      [bucksWait],
      "; Sushi Tier Vision is not owned, so Auto only shops until it is"
    );
    return {
      steps,
      picks: buy.picks,
      nextCycleMinutes,
      now,
      parked: now,
      changed: [],
    };
  }

  const model = fireModelFromSave(
    { ...station, upgradeLevels: [...levels] },
    input.cycles,
    knowledgeRate
  );
  // With the Wind the Cook tier is paced by the fill's fuel generation, from
  // the Board now to that Board cooked full (ADR 0015, 0040).
  const onBar = input.cookTierOnBar ?? savedCookTier(station);
  // A deeper Tier on the fuel bar stays near the pick's pace (#298, ADR 0050).
  const pick = autoCookTier(model, now, onBar);
  const picking = settingOn(settings.letScriptPickCookTier);
  const cookTier = picking ? pick.tier : onBar;
  const cost = fuelCost(cookTier);
  const priority = settings.priority ?? "auto";
  /** Every Burst is held with no Cook rate budget: one a Cycle, fuel the Bottleneck (ADR 0052). */
  const fillHold = fillHoldOnly({
    windOwned: model.windOwned === true,
    comboMeterOwned: upgradeOwned(levels, SUSHI_UPGRADE.comboMeter),
    priority,
    cookRateBudget: station.cookRateBudget ?? null,
  });
  const state = {
    fuel,
    cost,
    gen: fuelGen(model, now),
    cap: model.fuelCap,
    emptySlots: emptySlots(now),
    fillHold,
  };
  const b = bottleneck(state);

  // Slot layout and Fires (#218, ADR 0010), as the park mode decides them.
  const settingFires = settingOn(settings.letAutoSetFires);
  const mittens = upgradeOwned(levels, SUSHI_UPGRADE.movementMittens);
  let firePlan: FirePlan | null = null;
  let layout: SlotLayoutPlan | null = null;
  if (model.firesOwned.includes(FIRE.barium)) {
    if (mittens) {
      const lf = layoutFires(now, model, b);
      firePlan = lf.fires;
      layout = settingFires ? lf.layout : null;
    } else {
      firePlan = fireRule(now, model, b);
    }
  }
  if (mittens && layout === null) {
    layout = planSlotLayout(now, hotColumnsOf(now, now.fires));
  }
  if (
    layout !== null &&
    (layout.slotMoves.length > 0 || layout.deferred.length > 0)
  ) {
    const moves = layout.slotMoves.length;
    steps.push({
      kind: "slots",
      decision: `move ${plural(moves, "Slot")}${
        layout.deferred.length > 0 ? `, ${layout.deferred.length} deferred` : ""
      }`,
      reason: layout.slotMoves[0]?.reason ?? layout.deferred[0] ?? "",
      youDoThis: false,
      sources: ["save", "board read"],
    });
  }
  const laidOut = layout?.board ?? now;
  const fireChanges =
    firePlan === null
      ? 0
      : firePlan.fires.filter((f, c) => f !== now.fires[c]).length;
  if (firePlan !== null && fireChanges > 0) {
    const green = new Set(firePlan.green.columns);
    const others = [
      ...new Set(
        firePlan.fires.filter((f, c) => !green.has(c) && f !== FIRE.none)
      ),
    ];
    steps.push({
      kind: "fires",
      decision: `set ${plural(fireChanges, "Fire")}`,
      reason: `green under ${columnsText(firePlan.green.columns)} (${(firePlan.green.share * 100).toFixed(1)}% of sushi bucks)${
        others.length > 0
          ? `, ${others.map(fireName).join("/")} under the rest`
          : ""
      }: ${describeBottleneck(b, state)}`,
      youDoThis: !settingFires,
      sources: ["save", "board read"],
    });
  }
  const fires =
    settingFires && firePlan !== null ? firePlan.fires : laidOut.fires;
  const before: Board = { ...laidOut, fires };

  // Cook tier and Cook (ADR 0010, 0015). With the Wind the step always
  // shows, for its offset and Cooks per hour.
  if (pick.tier !== onBar || pick.cooksPerHour !== null) {
    steps.push({
      kind: "cook-tier",
      decision:
        pick.tier === onBar
          ? cookTierText(pick)
          : pick.cooksPerHour === null
            ? `set the Cook tier to Tier ${pick.tier}`
            : `set the fuel bar to ${cookTierText(pick)}`,
      reason: `${cookTierReason(pick, model)}${pick.tier !== onBar ? `; the fuel bar shows Tier ${onBar}` : ""}`,
      youDoThis: pick.tier !== onBar && !picking,
      sources: pick.cooksPerHour === null ? ["save"] : ["save", "board read"],
    });
  }
  const empty = emptySlots(before);
  const context = contextFromSave(
    { upgrades: levels, discovery: numbers(sushi[5]) },
    before
  );
  // With no Cook rate budget (#267) a Fill hold's Cycle stays in the station
  // while each more Cook's fuel comes within the 1-minute floor: it Cooks
  // every empty Slot this Cycle, whatever the fuel on hand.
  const refillHours = state.gen > 0 ? cost / state.gen : Infinity;
  const staysForFuel = fillHold && refillHours * 60 <= NEXT_CYCLE_MIN_MINUTES;
  const onHand = cost > 0 ? Math.floor(fuel / cost) : 0;
  const affordable = staysForFuel ? Math.max(empty, onHand) : onHand;
  const cooksNow = Math.min(empty, affordable);
  const short = fuel < cost && !staysForFuel;
  /** No Slot for the Cook the fuel covers: a Merge goes first. */
  const noSlot = fuel >= cost && empty === 0;
  steps.push({
    kind: "cook",
    decision: short
      ? `wait for fuel, then Cook Tier ${cookTier}`
      : noSlot
        ? `Cook nothing until a Merge frees a Slot`
        : `Cook Tier ${cookTier} into ${plural(cooksNow, "empty Slot")}`,
    reason: `${describeBottleneck(b, state)}${
      noSlot
        ? ""
        : staysForFuel && onHand < empty
          ? `; the fuel for each more Cook comes in ${hoursText(refillHours)}, so the Cycle stays in the station and Cooks as it comes`
          : b.kind === "none"
            ? "; each Cook's Tier is read, never predicted"
            : ""
    }`,
    youDoThis: false,
    sources: ["save", "board read"],
  });

  // Burst with the Priority's objective (ADR 0010, 0013).
  let after = before;
  let merges = 0;
  /** Slots the Consolidation frees after the held Burst; no Cook fills them this Cycle. */
  let consolidated = 0;
  // The hold (#252, #261): the Fill hold with the Wind, else the Record
  // hold; the best Combo is Auto's own when it has one.
  const record = input.bestCombo ?? stats[COMBO_RECORD_STAT] ?? 0;
  const refused = priority === "combo-record" && !context.comboMeterOwned;
  const hold = refused
    ? null
    : burstHold({ board: before, context, cookTier, record, priority });
  const holdCooks = short ? 0 : Math.min(empty, affordable);
  const holding = hold?.holding === true;
  /** The Board fills this Cycle, so the held Burst plays on it. */
  const heldBurst = holding && holdCooks === empty;
  const burstSteps: NextStep[] = [];
  /**
   * The objective of a Burst played as `mode` on a Board, as Auto plans it:
   * the Fill hold's Burst is held, played Combo first (ADR 0039), and no
   * Merge is charged for the Charcoal it frees (ADR 0035).
   */
  const held = isHeld(hold);
  const burstObjective = (mode: BurstMode) => (board: Board) => {
    const pph = progressPerHour(model, board, cookTier);
    return objectiveFor(
      burstPriority(priority, mode),
      { board, model, cookTier, fuel, held },
      [
        knowledgeTerm(knowledgeRate.knowledge, pph),
        ...(context.comboMeterOwned ? [comboRecordTerm(record, pph)] : []),
      ]
    );
  };
  /** The plan on a Board of a Burst played as `mode`. */
  const priorityPlan = (board: Board, mode: BurstMode = "free") => {
    const result = plan(
      board,
      context,
      burstObjective(mode)(board),
      input.budget ?? DEFAULT_BUDGET
    );
    const planned = result.kind === "plan" ? result.steps : [];
    const made = planned.filter((s) => s.kind === "merge").length;
    const gained =
      made === 0 || result.kind !== "plan"
        ? null
        : `${
            result.progressGained > 0
              ? `+${amount(result.progressGained)} Progress from Wind lifts`
              : `${plural(made, "Slot")} freed for Cooks`
          }${context.comboMeterOwned ? `, Combo ${result.comboScore}` : ""}`;
    return {
      merges: made,
      moves: planned.length - made,
      after: planned.at(-1)?.prediction ?? board,
      gained,
    };
  };
  if (refused) {
    burstSteps.push({
      kind: "burst",
      decision: "no Burst: Combo record refused",
      reason:
        "Combo Meter is not owned (Save), so no Combo counts; pick Auto or Push tier",
      youDoThis: false,
      sources: ["save"],
    });
  } else if (hold !== null && holding && !heldBurst) {
    const versus =
      hold.plannedCombo === null
        ? ""
        : `, planned ${hold.plannedCombo} vs best ${hold.record}`;
    burstSteps.push({
      kind: "burst",
      decision: `${holdName(hold.kind)}: ${hold.filled + holdCooks} of ${hold.owned} Slots${versus}`,
      reason: `${hold.reason}; the fuel fills ${plural(holdCooks, "Slot")} this Cycle, so no Burst until the Board is full`,
      youDoThis: false,
      sources: ["save", "board read"],
    });
  } else if (hold !== null && heldBurst && hold.kind === "record") {
    merges = hold.forecast?.merges ?? 0;
    after = hold.forecast?.board ?? cookedFull(before, cookTier);
    burstSteps.push({
      kind: "burst",
      decision: "Burst for a Combo record",
      reason: `${hold.reason}; ${plural(merges, "Merge")} in one Burst after ${plural(empty, "Cook")} fill the Board`,
      youDoThis: false,
      sources: ["board read"],
    });
  } else if (hold !== null && heldBurst) {
    // Fill hold (ADR 0015): the Bursts play on the Board cooked full, Swapped
    // first into the Arrangement whose Burst forecasts best (#272, ADR 0018).
    // Every held Burst is played Combo first (ADR 0039).
    const arrangement = pickArrangement(
      cookedFull(before, cookTier),
      context,
      burstObjective("held"),
      ADVISOR_ARRANGE_BUDGET
    );
    const full = priorityPlan(
      arrangement.picked.steps.at(-1)?.prediction ??
        cookedFull(before, cookTier),
      "held"
    );
    merges = full.merges;
    after = full.after;
    burstSteps.push({
      kind: "burst",
      decision: `Burst on the full Board: ${plural(merges, "Merge")}${full.moves > 0 ? ` and ${plural(full.moves, "Move/Swap")}` : ""}`,
      reason: `Fill hold — ${hold.reason}; ${plural(empty, "Cook")} fill the Board, then ${priority === "auto" ? HELD_AUTO_TEXT : PRIORITY_TEXT[priority]}${full.gained === null ? "; no Merge gains Progress or frees a Slot" : `: ${full.gained}`}; arranged first — ${arrangementText(arrangement, context.comboMeterOwned)}`,
      youDoThis: false,
      sources: ["board read"],
    });
    // The Consolidation (#275, ADR 0019) right after the held Burst.
    const c = consolidation(
      after,
      contextFromSave({ upgrades: levels, discovery: numbers(sushi[5]) }, after)
    );
    consolidated = c.freed;
    after = c.steps.at(-1)?.prediction ?? after;
    burstSteps.push({
      kind: "consolidation",
      decision:
        c.freed === 0
          ? "no Consolidation"
          : `Consolidation: ${plural(c.freed, "Merge")} of Stranded sushi`,
      reason: `after the held Burst every pair of Stranded sushi (above the Tier limit ${c.limitBefore}, below Tier ${TOP_TIER}) Merges, lowest Tier first, so the Slots free up for the next fill: ${
        c.freed === 0
          ? "none has a pair"
          : `${plural(c.freed, "Slot")} freed, Tier limit ${c.limitBefore}${c.limitAfter === c.limitBefore ? "" : ` -> ${c.limitAfter}`}`
      }`,
      youDoThis: false,
      sources: ["board read"],
    });
  } else {
    const result = priorityPlan(before);
    merges = result.merges;
    after = result.after;
    burstSteps.push({
      kind: "burst",
      decision:
        merges === 0
          ? "no Burst"
          : `Burst of ${plural(merges, "Merge")}${result.moves > 0 ? ` and ${plural(result.moves, "Move/Swap")}` : ""}`,
      reason:
        result.gained === null
          ? `${PRIORITY_TEXT[priority]}; no Merge gains Progress or frees a Slot`
          : `${PRIORITY_TEXT[priority]}: ${result.gained}${context.windOwned ? "" : "; Heat of the East Wind is not owned, so no Wind chains"}`,
      youDoThis: false,
      sources: ["board read"],
    });
  }

  // Cooks and Merges repeat while fuel and Slots allow: the Board ends full
  // when the fuel covers every Slot the Merges free.
  const cooks = short ? 0 : Math.min(empty + merges, affordable);
  const emptyAtEnd = empty + merges - cooks + consolidated;

  // Shakers (#242): Salt, then Pepper, on the Board after the Bursts and
  // Cooks when it is full; Saffron after the park.
  const shakerInputs = (board: Board, fuelNow: number): ShakerInputs => ({
    board,
    uses: {
      salt: stats[SHAKER_STAT.salt] ?? 0,
      pepper: stats[SHAKER_STAT.pepper] ?? 0,
      saffron: stats[SHAKER_STAT.saffron] ?? 0,
    },
    owned: shakersOwned(levels),
    discovery: numbers(sushi[5]),
    fuel: shakerFuelOf(levels, station.doubledUpgrades, model, board, fuelNow),
  });
  const usingShakers = settingOn(settings.letAutoUseShakers);
  const owned = shakersOwned(levels);
  // A held Burst's Board was cooked full before it: the Cooks after it fill what it frees.
  const cooksAfter = heldBurst ? cooks - empty : cooks;
  const filled = cookedInto(after, cookTier, cooksAfter);
  // Salt and Pepper go right before a held Burst, on its full Board (#252,
  // #261, #244): the held Burst leaves Slots empty, so not again after it.
  const saltFirst = heldBurst
    ? shakersAfterBursts({
        ...shakerInputs(
          cookedFull(before, cookTier),
          Math.max(0, fuel - empty * cost)
        ),
      })
    : null;
  const rest = shakersAfterBursts({
    ...shakerInputs(
      filled,
      saltFirst === null
        ? Math.max(0, fuel - cooks * cost)
        : Math.max(0, saltFirst.fuel - (cooks - empty) * cost)
    ),
    ...(saltFirst === null
      ? {}
      : { owned: { ...owned, salt: false, pepper: false } }),
  });
  const afterBursts = {
    uses: [
      ...(saltFirst?.uses ?? []).map((u): ShakerUse =>
        Object.assign({}, u, {
          reason: u.reason.replace(
            "on the full Board:",
            `on the full Board right before the ${hold?.kind === "fill" ? "held" : "record"} Burst:`
          ),
        })
      ),
      ...rest.uses,
    ],
    held: [...(saltFirst?.held ?? []), ...rest.held],
    fuel: rest.fuel,
  };
  if (!heldBurst) {
    steps.push(...burstSteps);
  }
  if (owned.salt || owned.pepper) {
    const names = afterBursts.uses.map((u) => shakerName(u.kind));
    steps.push({
      kind: "shakers",
      decision:
        names.length === 0
          ? "no Salt or Pepper this Cycle"
          : `use ${names.join(", then ")}`,
      reason: [...afterBursts.uses, ...afterBursts.held]
        .sort(
          (a, b) => SHAKER_KINDS.indexOf(a.kind) - SHAKER_KINDS.indexOf(b.kind)
        )
        .map((x) => x.reason)
        .join("; "),
      youDoThis: !usingShakers,
      sources: ["save", "board read"],
    });
  }
  if (heldBurst) {
    steps.push(...burstSteps);
  }

  // Park (ADR 0010).
  const parked = parkedLayout(after, model).board;
  const parkChanges = changedBetween(after, parked).length;
  steps.push({
    kind: "park",
    decision:
      parkChanges === 0
        ? "stay parked"
        : `park: ${plural(parkChanges, "Slot")} change`,
    reason:
      "the highest sushi go on the best Plate x Fire Slots (Hot Plates, green Fires), the leftovers in the orange columns first",
    youDoThis: false,
    sources: ["board read"],
  });

  const saffron = saffronAfterPark(
    shakerInputs(parkedLayout(filled, model).board, afterBursts.fuel)
  );
  if (saffron !== null) {
    steps.push({
      kind: "saffron",
      decision:
        saffron.kind === "use" ? saffron.use.decision : "no Saffron this Cycle",
      reason: saffron.kind === "use" ? saffron.use.reason : saffron.hold.reason,
      youDoThis: !usingShakers,
      sources: ["save", "board read"],
    });
  }

  // The Knowledge tab (#251): banked EXP becomes levels while it is open.
  const knowledge = knowledgeStep(
    pendingKnowledge(knowledgeBank(station), input.knowledgeExp)
  );
  if (knowledge !== null) {
    steps.push(knowledge);
  }

  // Sleep (ADR 0012): the earliest of the next Cook's fuel while a Slot is
  // empty, the next pick's bucks (buying on), and 60 min. A Fill hold waits
  // instead for the fuel of every empty Slot or the cap's share (ADR 0015).
  // Shake N' Bake's fuel from the uses Auto makes counts toward the next Cook.
  // Shake N' Bake's fuel stops at the cap (#244 live).
  const fuelLeft = usingShakers
    ? Math.min(
        model.fuelCap,
        afterBursts.fuel +
          (saffron?.kind === "use"
            ? shakerFuel(shakerInputs(after, 0).fuel)
            : 0)
      )
    : Math.max(0, fuel - cooks * cost);
  const gen = fuelGen(model, parked);
  // With no Cook rate budget (#267) a Fill hold's Cycle stays for the fuel
  // and the next one comes with the next Cook's fuel, with no 1-minute
  // floor; the limited mode wakes for every empty Slot or the cap's share.
  // On a full Board that action is the held Burst, at once (ADR 0052).
  const staying = hold?.kind === "fill" && fillHold;
  const fillWait = hold?.kind === "fill" && !staying && emptyAtEnd > 0;
  const nextCookWait = (from: number) => {
    const hours = gen > 0 ? Math.max(0, cost - from) / gen : Infinity;
    return {
      minutes: hours * 60,
      why: `fuel for the next Cook of Tier ${cookTier} in ${hoursText(hours)}`,
    };
  };
  const fuelWait = fillWait
    ? fillHoldWait({
        emptySlots: emptyAtEnd,
        cookTier,
        cost,
        fuel: fuelLeft,
        gen,
        cap: model.fuelCap,
      })
    : // A staying Cycle's first action is its first Cook: from the fuel on
      // hand while a Slot is empty now, else after the Bursts (#267).
      staying && empty > 0
      ? nextCookWait(fuel)
      : staying && merges > 0
        ? {
            minutes: 0,
            why: "the Board is full, so the held Burst goes at once: arranged, and with its stop",
          }
        : emptyAtEnd > 0
          ? nextCookWait(fuelLeft)
          : null;
  const nextCycleMinutes = sleep(
    [fuelWait, bucksWait],
    "",
    staying ? 0 : NEXT_CYCLE_MIN_MINUTES
  );

  return {
    steps,
    picks: buy.picks,
    nextCycleMinutes,
    now,
    parked,
    changed: changedBetween(now, parked),
  };
};
