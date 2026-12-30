/**
 * What to do next in the Sushi Station (#240): one pure function turns the
 * Save's Board and station, the settings and the formulas into steps in order,
 * each with its reason, for the Advisor to show. The Upgrade Script does the
 * buy step, the Cook Script the ones from the Slot layout to the Knowledge tab
 * (ADR 0119), the Spice Script the Shakers (ADR 0120). A step a setting turns
 * off carries `youDoThis`. No Script goes by this: each plans by what it reads.
 *
 * The Knowledge tab (#251) comes after the park when a level is pending.
 * With Heat of the East Wind the Burst step is the held Burst (#261, ADR
 * 0015), on the Board as full as the fuel makes it, followed by the
 * Consolidation (#275, ADR 0019); without it, a Record hold (#252) shows as
 * "Burst for a Combo record" when the fuel fills the Board. The Shakers step
 * goes before the Burst: Spice Cooks the Board full for it. The Cook tier with the Wind is `c* - k` within the
 * Cook rate budget.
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
import {
  burstHold,
  burstStart,
  burstWaitText,
  fillHoldOnly,
  type BurstMode,
  burstPriority,
  COMBO_RECORD_STAT,
  comboRecordTerm,
  cookBandLeft,
  cookBandOf,
  cookedFull,
  highestFirstBurst,
  isHeld,
  WIND_PLAN_MERGES,
} from "./hold";
import {
  cookBonusTiers,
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
  NEXT_CYCLE_MIN_MINUTES,
  objectiveFor,
  parkedLayout,
  progressPerHour,
} from "./optimizer";
import { type Budget, DEFAULT_BUDGET, liftProgress, plan } from "./planner";
import { settingOn, withCookRateBudget } from "./settings";
import {
  SHAKER_STAT,
  isUse,
  saffronAfterPark,
  shakerFuel,
  shakerFuelOf,
  shakerName,
  shakerOnFilled,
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
  | "knowledge";

/**
 * Where an answer comes from: `save` from the Save alone; `board read` means
 * a Script refreshes it from the screen at run time (the Advisor shows it as of
 * the Save's age).
 */
export type AnswerSource = "save" | "board read";

export type NextStep = {
  readonly kind: NextStepKind;
  /** What to do, e.g. "Cook Tier 36 into 6 empty Slots". */
  readonly decision: string;
  /** Why (the Advisor puts "because" before it). */
  readonly reason: string;
  /** A setting turns it off: the player does it. */
  readonly youDoThis: boolean;
  readonly sources: readonly AnswerSource[];
};

/** A step as one log line. */
export const stepLine = (step: NextStep): string =>
  `${step.decision} — ${step.reason}`;

export type NextStepsInput = {
  readonly station: SushiStationData;
  /** The Board: from a read, else the Save's. */
  readonly board?: Board;
  /** Fuel: from the screen, else the Save's. */
  readonly fuel?: number;
  /** Upgrade levels by id; else the Save's. */
  readonly levels?: readonly number[];
  readonly settings?: SushiSettings;
  readonly budget?: Budget;
  /** What recent Cook Runs did: the Knowledge rate's Creations (#253); else from Cooks. */
  readonly cycles?: CycleHistory;
  /** Knowledge EXP per 0-based Tier earned since the Save. */
  readonly knowledgeExp?: readonly number[];
  /** The best Combo (#252); else the Save's `Sushi[4][8]`. */
  readonly bestCombo?: number;
  /**
   * The Cook tier the fuel bar shows, when that is known better than by the
   * Save (#264); else the Save's `Sushi[4][4]`.
   */
  readonly cookTierOnBar?: number;
};

export type NextSteps = {
  readonly steps: readonly NextStep[];
  /** The levels the buy step buys, in order. */
  readonly picks: readonly UpgradePick[];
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
 * one Cook forecasts with (`HOLD_BUDGET`), so the next steps stay quick. The
 * Cooks' Tiers are read, never predicted, so Cook plans again on the Board as
 * read; the Advisor's is a preview.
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
 * after the reserve.
 */
const upgradeAfter = (
  shop: Shop,
  d: ShopDecision,
  reserve: number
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
              d.next.cost - (shop.bucks - reserve),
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
   * Research lacks the level and another has it. The first who has it: the
   * active character is not read here.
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
  options: ShopOptions & { reserveHours: number }
): { step: NextStep; picks: UpgradePick[] } => {
  const { reserveHours } = options;
  const { picks, end } = planShopping(shop, options);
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
        youDoThis: false,
        sources,
      },
      picks,
    };
  }
  const next = upgradeAfter(shop, end, reserveOf(shop, reserveHours));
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
      youDoThis: false,
      sources,
    },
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

/** Whether two sushi of one Tier under the Top Tier are there to Merge. */
const hasPairOn = (board: Board): boolean => {
  const tiers = board.positions.flatMap((p) =>
    p.kind === "slot" && typeof p.sushi === "number" && p.sushi < TOP_TIER
      ? [p.sushi]
      : []
  );
  return new Set(tiers).size < tiers.length;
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

/** Every Burst with the Wind, whatever the Priority (ADR 0121). */
const WIND_TEXT =
  "with Heat of the East Wind the highest pair Merges first, while there is fodder";

/** What to do next over `input.board` (else the Save's Board). */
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

  const knowledgeRate = knowledgeRateFromSave(station, input.cycles);
  // Bucks per hour carry the best Combo (#264).
  const shop = shopFromSave(station, levels, input.bestCombo);
  const buy = buyStep(shop, {
    reserveHours,
    extraTerms: upgradeTerms(station, input.cycles, knowledgeRate),
  });
  const steps: NextStep[] = [buy.step];

  if (!upgradeOwned(levels, SUSHI_UPGRADE.tierVision)) {
    // Cook cannot read the Board without it.
    return {
      steps,
      picks: buy.picks,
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
  const band = cookBandOf(
    cookTier,
    cookBonusTiers({ ...station, upgradeLevels: [...levels] })
  );
  const cost = fuelCost(cookTier);
  const priority = settings.priority ?? "auto";
  /** Every Burst is held with no Cook rate budget: one a Run, fuel the Bottleneck (ADR 0052). */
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

  // Slot layout and Fires (#218, ADR 0010), as Cook lays them.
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
  // With no Cook rate budget (#267) Cook stays in the station
  // while each more Cook's fuel comes within the 1-minute floor: it fills
  // every empty Slot this Run, whatever the fuel on hand.
  const refillHours = state.gen > 0 ? cost / state.gen : Infinity;
  const staysForFuel =
    (station.cookRateBudget ?? null) === null &&
    refillHours * 60 <= NEXT_CYCLE_MIN_MINUTES;
  const onHand = cost > 0 ? Math.floor(fuel / cost) : 0;
  const affordable = staysForFuel ? Math.max(empty, onHand) : onHand;
  const cooksNow = Math.min(empty, affordable);
  const short = fuel < cost && !staysForFuel;
  /** No Slot for the Cook the fuel covers: a Merge goes first. */
  const noSlot = fuel >= cost && empty === 0;
  /** A Merge can free one: two sushi of a Tier under the Top Tier. */
  const hasPair = hasPairOn(before);
  steps.push({
    kind: "cook",
    decision: short
      ? `wait for fuel, then Cook Tier ${cookTier}`
      : noSlot
        ? hasPair
          ? `Cook nothing until a Merge frees a Slot`
          : `Cook nothing: the Board is full, with no pair to Merge`
        : `Cook Tier ${cookTier} into ${plural(cooksNow, "empty Slot")}`,
    reason: `${describeBottleneck(b, state)}${
      noSlot
        ? ""
        : staysForFuel && onHand < empty
          ? `; the fuel for each more Cook comes in ${hoursText(refillHours)}, so Cook stays in the station and Cooks as it comes`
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
  // The hold (#252, #261): the Fill hold with the Wind, else the Record
  // hold.
  const record = input.bestCombo ?? stats[COMBO_RECORD_STAT] ?? 0;
  const refused = priority === "combo-record" && !context.comboMeterOwned;
  const hold = refused
    ? null
    : burstHold({ board: before, context, band, record, priority });
  const holdCooks = short ? 0 : Math.min(empty, affordable);
  const holding = hold?.holding === true;
  /** The fuel fills the Board this Run. */
  const isFilled = holdCooks === empty;
  /** A held Burst: the Fill hold's on the Board as full as it gets, the Record
   *  hold's on a full one only (ADR 0119). */
  const heldBurst = holding && (hold?.kind === "fill" || isFilled);
  const contextOn = (board: Board) =>
    contextFromSave({ upgrades: levels, discovery: numbers(sushi[5]) }, board);
  /** The Consolidation on a Board, as Cook makes it (ADR 0019, 0121). */
  const consolidationOn = (board: Board) =>
    consolidation(board, contextOn(board));
  const consolidationStep = (
    c: ReturnType<typeof consolidation>,
    when: string
  ): NextStep => ({
    kind: "consolidation",
    decision:
      c.freed === 0
        ? "no Consolidation"
        : `Consolidation: ${plural(c.freed, "Merge")} of Stranded sushi`,
    reason: `${when} every pair of Stranded sushi (above the Tier limit ${c.limitBefore}, below Tier ${TOP_TIER}) Merges, lowest Tier first, so the Slots free up for the next fill: ${
      c.freed === 0
        ? "none has a pair"
        : `${plural(c.freed, "Slot")} freed, Tier limit ${c.limitBefore}${c.limitAfter === c.limitBefore ? "" : ` -> ${c.limitAfter}`}`
    }`,
    youDoThis: false,
    sources: ["board read"],
  });
  /** The Board after its first Cooks. */
  const firstCooked = cookedInto(before, cookTier, holdCooks);
  /** A Cook that costs more than the fuel cap is never paid. */
  const canCook = cost <= model.fuelCap;
  const startOn = (board: Board) =>
    context.windOwned
      ? burstStart(board, contextOn(board), band, canCook)
      : null;
  const firstStart = startOn(firstCooked);
  /** Pairs above the Tier limit go first where no Fill hold's Burst comes, and
   *  where its sweeps would have no fodder (ADR 0121). */
  const isSweepWasted =
    firstStart !== null &&
    (!firstStart.starts || cookBandLeft(firstCooked, band) === 0);
  const first =
    firstStart !== null && (isSweepWasted || hold?.kind !== "fill")
      ? consolidationOn(firstCooked)
      : null;
  const freedFirst = first?.freed ?? 0;
  /** The Cooks before the Burst: where a sweep would be wasted, the Slots the
   *  first Consolidation frees too. */
  const cooksIn = short
    ? 0
    : Math.min(empty + (isSweepWasted ? freedFirst : 0), affordable);
  /** The Board the Burst starts on under a hold. */
  const cooked =
    first === null || freedFirst === 0
      ? firstCooked
      : cookedInto(
          first.steps.at(-1)!.prediction,
          cookTier,
          cooksIn - holdCooks
        );
  /** With the Wind: whether the Burst starts then (ADR 0121). */
  const start = isSweepWasted ? startOn(cooked) : firstStart;
  /** The Merges are planned on the Board after its Cooks. */
  const onCooked = holding || context.windOwned;
  const burstSteps: NextStep[] = [];
  /**
   * The objective of a Burst played as `mode` on a Board, as Cook plans it.
   * Under the Fill hold no Merge is charged for the Charcoal it frees (ADR
   * 0035).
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
  const planOfWind = (board: Board) => {
    const { steps, comboScore } = highestFirstBurst(
      board,
      contextOn(board),
      band,
      WIND_PLAN_MERGES
    );
    return {
      kind: "plan" as const,
      steps,
      comboScore,
      progressGained: liftProgress(steps),
    };
  };
  const burstText = context.windOwned ? WIND_TEXT : PRIORITY_TEXT[priority];
  /** Why a Board gets no Burst. */
  const noMerge = "no Merge gains Progress or frees a Slot";
  /** The first plan on a Board of a Burst played as `mode`: with the Wind the
   *  highest pair first (ADR 0121), as Cook plays it. */
  const priorityPlan = (board: Board, mode: BurstMode = "free") => {
    const result = context.windOwned
      ? planOfWind(board)
      : plan(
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
  if (first !== null && freedFirst > 0) {
    // The Slots it frees are Cooked into, and the Burst is weighed on that.
    burstSteps.push(
      consolidationStep(
        first,
        "before any Burst, as no Wind chain starts from them,"
      )
    );
    after = cooked;
  }
  if (refused) {
    burstSteps.push({
      kind: "burst",
      decision: "no Burst: Combo record refused",
      reason:
        "Combo Meter is not owned (Save), so no Combo counts; pick Auto or Push tier",
      youDoThis: false,
      sources: ["save"],
    });
  } else if (start !== null && !start.starts && hasPairOn(cooked)) {
    after = cooked;
    burstSteps.push({
      kind: "burst",
      decision: canCook
        ? "no Burst yet: keep the pairs for more Cooks"
        : "no Burst: set a lower Cook tier",
      reason: `${WIND_TEXT}; ${burstWaitText(start)}`,
      youDoThis: false,
      sources: ["board read"],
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
    // Fill hold (ADR 0015): the Bursts play on the Board as cooked, sorted
    // first by Tier going down (ADR 0018, 0119). The highest pair Merges first (ADR 0121).
    const arrangement = pickArrangement(
      cooked,
      contextOn(cooked),
      burstObjective("held"),
      ADVISOR_ARRANGE_BUDGET,
      "descending",
      band
    );
    const emptyLeft = emptySlots(cooked);
    const full = priorityPlan(
      arrangement.picked.steps.at(-1)?.prediction ?? cooked,
      "held"
    );
    merges = full.merges;
    after = full.after;
    burstSteps.push({
      kind: "burst",
      decision: `Burst on the ${emptyLeft === 0 ? "full Board" : `Board with ${plural(emptyLeft, "empty Slot")}`}: ${plural(merges, "Merge")}${full.moves > 0 ? ` and ${plural(full.moves, "Move/Swap")}` : ""}`,
      reason: `Fill hold — ${hold.reason}; ${emptyLeft === 0 ? `${plural(cooksIn, "Cook")} fill the Board` : `the fuel is there for ${plural(cooksIn, "Cook")}`}, then ${WIND_TEXT}${full.gained === null ? `; ${noMerge}` : `: ${full.gained}`}; sorted first — ${arrangementText(arrangement, context.comboMeterOwned)}`,
      youDoThis: false,
      sources: ["board read"],
    });
    // The Consolidation (#275, ADR 0019) right after the held Burst.
    const c = consolidationOn(after);
    after = c.steps.at(-1)?.prediction ?? after;
    burstSteps.push(consolidationStep(c, "after the held Burst"));
  } else {
    // With the Wind Cook merges after its Cooks, which are the fodder.
    const board = onCooked ? cooked : before;
    const result = priorityPlan(board);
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
          ? `${burstText}; ${noMerge}`
          : `${burstText}: ${result.gained}${context.windOwned ? "" : "; Heat of the East Wind is not owned, so no Wind chains"}`,
      youDoThis: false,
      sources: ["board read"],
    });
  }

  // Cooks and Merges repeat while fuel and Slots allow: the Board ends full
  // when the fuel covers every Slot the Merges free.
  const cooks = short ? 0 : Math.min(empty + freedFirst + merges, affordable);

  // Shakers (#242), each by the Spice Script (ADR 0120). For Salt and Pepper it
  // Cooks the Board full first, so they go before the Merges free Slots again.
  // Each is judged on the Board as it is now, as its Dashboard alert is.
  const owned = shakersOwned(levels);
  const uses = {
    salt: stats[SHAKER_STAT.salt] ?? 0,
    pepper: stats[SHAKER_STAT.pepper] ?? 0,
    saffron: stats[SHAKER_STAT.saffron] ?? 0,
  };
  const fuelOn = (board: Board, fuel: number) =>
    shakerFuelOf(levels, station.doubledUpgrades, model, board, fuel);
  const onFilled = (["salt", "pepper"] as const)
    .filter((kind) => owned[kind])
    .map((kind) =>
      shakerOnFilled(kind, {
        board: now,
        uses,
        owned,
        discovery: numbers(sushi[5]),
        fuel,
        cookTier,
        fuelOn,
      })
    );
  const used = onFilled.filter(isUse);
  if (onFilled.length > 0) {
    steps.push({
      kind: "shakers",
      decision:
        used.length === 0
          ? "no Salt or Pepper now"
          : `use ${used.map(({ kind }) => shakerName(kind)).join(", then ")}`,
      reason: onFilled.map(({ reason }) => reason).join("; "),
      youDoThis: false,
      sources: ["save", "board read"],
    });
  }
  steps.push(...burstSteps);

  // Park (ADR 0010).
  const parked = parkedLayout(after, model).board;
  const parkChanges = changedBetween(after, parked).length;
  steps.push({
    kind: "park",
    decision:
      parkChanges === 0
        ? "stay organized"
        : `organize: ${plural(parkChanges, "Slot")} change`,
    reason:
      "the highest sushi go on the best Plate x Fire Slots (Hot Plates, green Fires), the leftovers in the orange columns first",
    youDoThis: false,
    sources: ["board read"],
  });

  // Saffron on the parked Board, with the fuel the Cooks and the uses leave.
  const filled = parkedLayout(
    cookedInto(after, cookTier, onCooked ? cooks - cooksIn : cooks),
    model
  ).board;
  const saffronFuel = fuelOn(filled, Math.max(0, fuel - cooks * cost));
  const saffron = saffronAfterPark({
    board: filled,
    uses,
    owned,
    discovery: numbers(sushi[5]),
    fuel: {
      ...saffronFuel,
      fuel: Math.min(
        model.fuelCap,
        saffronFuel.fuel + used.length * shakerFuel(saffronFuel)
      ),
    },
  });
  if (saffron !== null) {
    steps.push({
      kind: "saffron",
      decision:
        saffron.kind === "use" ? saffron.use.decision : "no Saffron now",
      reason: saffron.kind === "use" ? saffron.use.reason : saffron.hold.reason,
      youDoThis: false,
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

  return {
    steps,
    picks: buy.picks,
    now,
    parked,
    changed: changedBetween(now, parked),
  };
};
