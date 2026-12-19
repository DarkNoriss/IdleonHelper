/**
 * Auto's next steps (#240): one pure function turns a Board (from the Save or
 * a read), the Save's station, the settings and the formulas into the steps
 * of a Cycle in order (buy, Slot layout, Fires, Cook tier, Cook or wait for
 * fuel, Burst, Shakers, park, sleep), each with its reason. Auto logs these
 * strings (`stepLine`); the Advisor renders them. A step a setting turns off
 * carries `youDoThis`.
 *
 * The Knowledge tab (#251) comes after the park when a level is pending.
 * The Record hold (#252) shows in the Burst step ("Hold for a Combo record",
 * "Burst for a Combo record", the Shakers step then before it). Seam left for
 * ADR 0013: #241 reads `nextCycleMinutes` for the Queue.
 *
 * @see docs/game-data/sushi-station.md
 */
import { upgLvReq } from "@/parsers/sushi-station-formulas";
import type { SushiSettings } from "@/types/scripts";
import type { SushiStationData } from "@/types/sushi-station";
import {
  type Board,
  boardFromSave,
  contextFromSave,
  POSITIONS,
  type Position,
} from "./board";
import {
  type KnowledgeLevels,
  knowledgeBank,
  knowledgeTerm,
  pendingKnowledge,
} from "./knowledge";
import { type CycleHistory, knowledgeRateFromSave } from "./knowledge-rate";
import {
  bottleneck,
  describeBottleneck,
  emptySlots,
  FIRE,
  type FirePlan,
  fireName,
  fireRule,
  fuelCost,
  fuelGen,
  objectiveFor,
  parkedLayout,
  pickCookTier,
  progressPerHour,
  stationModelFromSave,
} from "./optimizer";
import { type Budget, DEFAULT_BUDGET, plan } from "./planner";
import { comboRecordTerm, cookedFull, recordHold } from "./record-hold";
import {
  SHAKER_KINDS,
  SHAKER_STAT,
  SHAKER_UPGRADE_ID,
  type ShakerInputs,
  type ShakerUse,
  saffronAfterPark,
  shakerFuel,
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
import {
  decideUpgrade,
  MUST_HAVE_IDS,
  planShopping,
  positionOf,
  reserveOf,
  type Shop,
  type ShopDecision,
  type ShopOptions,
  shopFromSave,
  shopMetrics,
  type UpgradePick,
  upgradeName,
} from "./upgrades";

export type NextStepKind =
  | "buy"
  | "slots"
  | "fires"
  | "cook-tier"
  | "cook"
  | "burst"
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

/** The next Cycle comes at most this long after one ends (ADR 0012). */
export const NEXT_CYCLE_MAX_MINUTES = 60;
/** ... and never sooner than this. */
export const NEXT_CYCLE_MIN_MINUTES = 1;

/** Upgrade ids (`Sushi[2]`) the steps read. */
const ID = {
  movementMittens: 42,
  tierVision: 43,
} as const;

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
  Math.max(1, Number(docOf(station)[4]?.[4] ?? 1) || 1);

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
    : h < 1
      ? `${Math.max(0, Math.round(h * 60))} min`
      : `${h.toFixed(1)} h`;

const plural = (n: number, word: string): string =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

const columnsText = (columns: readonly number[]): string =>
  columns.length === 0
    ? "no column"
    : `column${columns.length === 1 ? "" : "s"} ${columns.map((c) => c + 1).join(", ")}`;

const on = (flag: boolean | undefined): boolean => flag !== false;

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
  const bph = shopMetrics(shop.station).bucksPerHour(shop.levels);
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
  } = {}
): NextUpgrade | null => {
  const shop = shopFromSave(station, options.levels);
  const reserveHours = options.reserveHours ?? 0;
  const extraTerms = [knowledgeRateFromSave(station, options.cycles).term];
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
    const owned = (levels[id] ?? 0) >= 1;
    return {
      id,
      name: upgradeName(id),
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

/** Auto's next steps over `input.board` (else the Save's Board). */
export const nextSteps = (input: NextStepsInput): NextSteps => {
  const { station } = input;
  const settings = input.settings ?? {};
  const levels = input.levels ?? station.upgradeLevels;
  const sushi = docOf(station);
  const stats = numbers(sushi[4]);
  const now = input.board ?? saveBoard(station);
  const fuel = input.fuel ?? station.fuelCurrent;
  const reserveHours = settings.reserveHours ?? 0;
  const buying = on(settings.letAutoBuyUpgrades);

  const knowledgeRate = knowledgeRateFromSave(station, input.cycles);
  const shop = shopFromSave(station, levels);
  const buy = buyStep(
    shop,
    { reserveHours, extraTerms: [knowledgeRate.term] },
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
    note = ""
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
    const minutes = Math.max(
      NEXT_CYCLE_MIN_MINUTES,
      Math.min(NEXT_CYCLE_MAX_MINUTES, Math.ceil(best.minutes))
    );
    steps.push({
      kind: "sleep",
      decision: `sleep ${minutes} min`,
      reason: `the next useful action: ${best.why}${
        best.minutes < NEXT_CYCLE_MIN_MINUTES
          ? `, never under ${NEXT_CYCLE_MIN_MINUTES} min`
          : ""
      }${note}`,
      youDoThis: false,
      sources: ["save", "board read"],
    });
    return minutes;
  };

  if ((levels[ID.tierVision] ?? 0) < 1) {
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

  const model = stationModelFromSave({
    ...station,
    upgradeLevels: [...levels],
  });
  const pick = pickCookTier(model);
  const onBar = savedCookTier(station);
  const picking = on(settings.letScriptPickCookTier);
  const cookTier = picking ? pick : onBar;
  const cost = fuelCost(cookTier);
  const state = {
    fuel,
    cost,
    gen: fuelGen(model, now),
    cap: model.fuelCap,
    emptySlots: emptySlots(now),
  };
  const b = bottleneck(state);

  // Slot layout and Fires (#218, ADR 0010), as the park mode decides them.
  const settingFires = on(settings.letAutoSetFires);
  const mittens = (levels[ID.movementMittens] ?? 0) >= 1;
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

  // Cook tier and Cook (ADR 0010).
  if (pick !== onBar) {
    steps.push({
      kind: "cook-tier",
      decision: `set the Cook tier to Tier ${pick}`,
      reason: `Tier ${pick} is the highest at or below the max Cook tier (Tier ${model.maxCookTier}) whose cost, ${amount(fuelCost(pick))} fuel, fits under the cap of ${amount(model.fuelCap)}; the fuel bar shows Tier ${onBar}`,
      youDoThis: !picking,
      sources: ["save"],
    });
  }
  const empty = emptySlots(before);
  const affordable = cost > 0 ? Math.floor(fuel / cost) : 0;
  const cooksNow = Math.min(empty, affordable);
  steps.push({
    kind: "cook",
    decision:
      b.kind === "fuel"
        ? `wait for fuel, then Cook Tier ${cookTier}`
        : b.kind === "slots"
          ? `Cook nothing until a Merge frees a Slot`
          : `Cook Tier ${cookTier} into ${plural(cooksNow, "empty Slot")}`,
    reason: `${describeBottleneck(b, state)}${
      b.kind === "none" ? "; each Cook's Tier is read, never predicted" : ""
    }`,
    youDoThis: false,
    sources: ["save", "board read"],
  });

  // Burst with the Priority's objective (ADR 0010, 0013).
  const priority = settings.priority ?? "auto";
  const context = contextFromSave(
    { upgrades: levels, discovery: numbers(sushi[5]) },
    before
  );
  let after = before;
  let merges = 0;
  // Record hold (#252, ADR 0013): the best Combo is Auto's own when it has one.
  const record = input.bestCombo ?? stats[8] ?? 0;
  const refused = priority === "combo-record" && !context.comboMeterOwned;
  const hold = refused
    ? null
    : recordHold({ board: before, context, cookTier, record, priority });
  const holdCooks = b.kind === "fuel" ? 0 : Math.min(empty, affordable);
  const recordBurst = hold?.holding === true && holdCooks === empty;
  const burstSteps: NextStep[] = [];
  if (refused) {
    burstSteps.push({
      kind: "burst",
      decision: "no Burst: Combo record refused",
      reason:
        "Combo Meter is not owned (Save), so no Combo counts; pick Auto or Push tier",
      youDoThis: false,
      sources: ["save"],
    });
  } else if (hold?.holding === true && !recordBurst) {
    burstSteps.push({
      kind: "burst",
      decision: `Hold for a Combo record: ${hold.filled + holdCooks} of ${hold.owned} Slots, planned ${hold.plannedCombo} vs best ${hold.record}`,
      reason: `${hold.reason}; the fuel fills ${plural(holdCooks, "Slot")} this Cycle, so no Burst until the Board is full`,
      youDoThis: false,
      sources: ["save", "board read"],
    });
  } else if (hold !== null && recordBurst) {
    merges = hold.forecast.merges;
    after = hold.forecast.board;
    burstSteps.push({
      kind: "burst",
      decision: "Burst for a Combo record",
      reason: `${hold.reason}; ${plural(merges, "Merge")} in one Burst after ${plural(empty, "Cook")} fill the Board`,
      youDoThis: false,
      sources: ["board read"],
    });
  } else {
    const pph = progressPerHour(model, before, cookTier);
    const objective = objectiveFor(
      priority,
      { board: before, model, cookTier, fuel },
      [
        knowledgeTerm(knowledgeRate.knowledge, pph),
        ...(context.comboMeterOwned ? [comboRecordTerm(record, pph)] : []),
      ]
    );
    const result = plan(
      before,
      context,
      objective,
      input.budget ?? DEFAULT_BUDGET
    );
    const planned = result.kind === "plan" ? result.steps : [];
    merges = planned.filter((s) => s.kind === "merge").length;
    after = planned.at(-1)?.prediction ?? before;
    const moves = planned.length - merges;
    burstSteps.push({
      kind: "burst",
      decision:
        merges === 0
          ? "no Burst"
          : `Burst of ${plural(merges, "Merge")}${moves > 0 ? ` and ${plural(moves, "Move/Swap")}` : ""}`,
      reason:
        merges === 0 || result.kind !== "plan"
          ? `${PRIORITY_TEXT[priority]}; no Merge gains Progress or frees a Slot`
          : `${PRIORITY_TEXT[priority]}: ${
              result.progressGained > 0
                ? `+${amount(result.progressGained)} Progress from Wind lifts`
                : `${plural(merges, "Slot")} freed for Cooks`
            }${
              context.comboMeterOwned ? `, Combo ${result.comboScore}` : ""
            }${context.windOwned ? "" : "; Heat of the East Wind is not owned, so no Wind chains"}`,
      youDoThis: false,
      sources: ["board read"],
    });
  }

  // Cooks and Merges repeat while fuel and Slots allow: the Board ends full
  // when the fuel covers every Slot the Merges free.
  const cooks = b.kind === "fuel" ? 0 : Math.min(empty + merges, affordable);
  const emptyAtEnd = empty + merges - cooks;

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
    fuel: {
      fuel: fuelNow,
      cap: model.fuelCap,
      gen: fuelGen(model, board),
      shakeNBake: levels[SHAKER_UPGRADE_ID.shakeNBake] ?? 0,
      overtuned: (levels[SHAKER_UPGRADE_ID.overtunedFuel] ?? 0) >= 1,
    },
  });
  const usingShakers = on(settings.letAutoUseShakers);
  const owned = shakersOwned(levels);
  // A record Burst's Board was cooked full before it: the Cooks after it fill what it frees.
  const cooksAfter = recordBurst ? cooks - empty : cooks;
  const filled = cookedInto(after, cookTier, cooksAfter);
  // Salt goes right before a record Burst, on its full Board (#252); Pepper after the Bursts.
  const saltFirst = recordBurst
    ? shakersAfterBursts({
        ...shakerInputs(cookedFull(before, cookTier), fuel - empty * cost),
        owned: { ...owned, pepper: false },
      })
    : null;
  const rest = shakersAfterBursts({
    ...shakerInputs(
      filled,
      (saltFirst?.fuel ?? fuel - empty * cost) - (cooks - empty) * cost
    ),
    ...(saltFirst === null ? {} : { owned: { ...owned, salt: false } }),
  });
  const afterBursts = {
    uses: [
      ...(saltFirst?.uses ?? []).map((u): ShakerUse =>
        Object.assign({}, u, {
          reason: u.reason.replace(
            "on the full Board:",
            "on the full Board right before the record Burst:"
          ),
        })
      ),
      ...rest.uses,
    ],
    held: [...(saltFirst?.held ?? []), ...rest.held],
    fuel: rest.fuel,
  };
  if (!recordBurst) {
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
  if (recordBurst) {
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
  // empty, the next pick's bucks (buying on), and 60 min.
  // Shake N' Bake's fuel from the uses Auto makes counts toward the next Cook.
  const fuelLeft = usingShakers
    ? afterBursts.fuel +
      (saffron?.kind === "use" ? shakerFuel(shakerInputs(after, 0).fuel) : 0)
    : fuel - cooks * cost;
  const gen = fuelGen(model, parked);
  const fuelWait =
    emptyAtEnd > 0
      ? {
          minutes:
            (gen > 0 ? Math.max(0, cost - fuelLeft) / gen : Infinity) * 60,
          why: `fuel for the next Cook of Tier ${cookTier} in ${hoursText(
            gen > 0 ? Math.max(0, cost - fuelLeft) / gen : Infinity
          )}`,
        }
      : null;
  const nextCycleMinutes = sleep([fuelWait, bucksWait]);

  return {
    steps,
    picks: buy.picks,
    nextCycleMinutes,
    now,
    parked,
    changed: changedBetween(now, parked),
  };
};
