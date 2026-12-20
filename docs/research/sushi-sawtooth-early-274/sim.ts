/**
 * #274 (map #205): the #271 simulator with a per-Burst trace hook.
 * Arrange the held full Board before its Burst (#271, map #205): the #260
 * simulator (Auto's Cycle on the real rules module and planner) with an
 * arrangement step between the last Cook of a Fill hold and its Burst.
 *
 * Run: bun docs/research/sushi-sawtooth-early-274/sim.ts <shape> <policy> <cap> [hours] [seeds] [width]
 */
import { parseSushiStation } from "@/parsers/sushi-station";
import sampleSave from "../../game-data/sample-save.json";
import { tierLimit } from "@/shared/sushi/board";
import {
  type Board,
  boardFromSave,
  COLUMNS,
  contextFromSave,
  defaultContext,
  highestOn,
  POSITIONS,
  type SushiContext,
  withSushi,
} from "@/shared/sushi/board";
import {
  emptySlots,
  fuelCost,
  fuelGen,
  objectiveFor,
  parkedLayout,
  pickCookTier,
  type StationModel,
  stationModelFromSave,
} from "@/shared/sushi/optimizer";
import { boardProgress, plan, sushiProgress } from "@/shared/sushi/planner";
import { planBurst } from "@/shared/sushi/hold";
import { planPark } from "@/shared/sushi/sort";
import { drag } from "@/shared/sushi/rules";
import { knowledgeModelFromSave } from "@/shared/sushi/knowledge";
import { upgradeQTY, SUSHI_UPGRADE, knowledgeBonusTotals } from "@/parsers/sushi-station-formulas";

type Shape = {
  name: string;
  board: Board;
  ctx: SushiContext;
  model: StationModel;
  /** fuel per hour, constant (Charcoal changes not modelled) */
  gen: number;
  bonusPct: number;
  worth?: (tier: number) => number;
  exp?: number;
};

type CookPolicy = {
  name: string;
  /** Tier for a Cook landing at `at` on `board`; `n` is the Cook's index within the current fill. */
  tier: (board: Board, at: number, n: number, cStar: number) => number;
  hold: boolean;
  park: boolean;
  /** Before a held full Board's Burst: the Tier each owned Slot should hold (row-major Slots in, Tiers out). */
  arrange?: (tiers: number[]) => number[];
  /** Arrange by forecast: each candidate's whole Burst is forecast, the best Progress wins. */
  arrangeBest?: readonly ((tiers: number[]) => number[])[];
  /** Rank the forecasts by the highest Tier they leave first, then Progress. */
  arrangeByHighest?: boolean;
  /** #274: forecast each candidate over this many Bursts (Cooks at the policy's Tier between them, parked). */
  forecastBursts?: number;
  /** #274: after each held Burst, Merge every pair above the Tier limit, lowest Tier first (0 Progress each). */
  consolidate?: boolean;
  /** #274: the Burst's objective values each Merge's freed Slot as a Cook, whatever the fuel. */
  slotWorth?: boolean;
  /** #274: the Burst's objective is Priority Push tier (highest Tier first). */
  pushTier?: boolean;
};

/** Owned Slots with a readable sushi, row-major. */
const filledSlots = (b: Board): number[] =>
  b.positions.flatMap((p, at) => (p.kind === "slot" && typeof p.sushi === "number" ? [at] : []));

/** Swaps that put `want[i]` on `slots[i]`, through the park sort (an order whose i-th Slot gets the i-th highest). */
const arrangeBoard = (
  b: Board,
  ctx: SushiContext,
  want: (tiers: number[]) => number[]
): { board: Board; drags: number } => {
  const slots = filledSlots(b);
  const tiers = slots.map((at) => (b.positions[at] as { sushi: number }).sushi);
  const target = want(tiers);
  const order = slots
    .map((at, i) => ({ at, t: target[i]!, i }))
    .sort((x, y) => y.t - x.t || x.i - y.i)
    .map((x) => x.at);
  const steps = planPark(b, ctx, order);
  return { board: steps.at(-1)?.prediction ?? b, drags: steps.length };
};

/**
 * Merge every pair of sushi above the Tier limit (and below the Top Tier), lowest Tier first, until
 * none is left; each is a plain Merge (no chain starts above the limit), and each may raise the
 * highest Tier ever and with it the limit.
 */
export const consolidate = (b: Board, ctx: SushiContext): { board: Board; ctx: SushiContext; drags: number } => {
  let drags = 0;
  for (;;) {
    const lim = tierLimit(ctx);
    const byTier = new Map<number, number[]>();
    b.positions.forEach((p, at) => {
      if (p.kind === "slot" && typeof p.sushi === "number" && p.sushi > lim && p.sushi < ctx.topTier)
        byTier.set(p.sushi, [...(byTier.get(p.sushi) ?? []), at]);
    });
    const tier = [...byTier.keys()].sort((x, y) => x - y).find((t) => byTier.get(t)!.length >= 2);
    if (tier === undefined) return { board: b, ctx, drags };
    const [to, from] = byTier.get(tier)!;
    const o = drag(b, ctx, from!, to!);
    if (o.kind !== "merge") throw new Error("consolidate: not a merge");
    b = o.board;
    ctx = o.context;
    drags++;
  }
};

/** One staircase over the whole Board in the Wind's order: descending, row-major. */
export const descending = (tiers: number[]): number[] => [...tiers].sort((a, b) => b - a);

/** Strictly descending runs, each taking one sushi of every Tier left, highest run first. */
export const sawtooth = (tiers: number[]): number[] => {
  const count = new Map<number, number>();
  for (const t of tiers) count.set(t, (count.get(t) ?? 0) + 1);
  const keys = [...count.keys()].sort((a, b) => b - a);
  const out: number[] = [];
  while (out.length < tiers.length) {
    for (const k of keys) {
      const n = count.get(k)!;
      if (n > 0) {
        out.push(k);
        count.set(k, n - 1);
      }
    }
  }
  return out;
};

/** Fuel per hour: the Shape's base with the Board's Charcoal (orange) columns. */
const fuelGen_ = (shape: Shape, board: Board): number =>
  fuelGen({ fuelGenBase: shape.gen, fireEffectBase: shape.model.fireEffectBase }, board);

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

const firstEmpty = (b: Board) =>
  b.positions.findIndex((p) => p.kind === "slot" && p.sushi === null);

/** Left neighbour in row-major order (the Wind's walk), as a Tier, else 0. */
const leftOf = (b: Board, at: number): number => {
  const p = b.positions[at - 1];
  return p?.kind === "slot" && typeof p.sushi === "number" ? p.sushi : 0;
};

export type BurstEvent = {
  t: number;
  /** Tiers of the owned Slots, row-major (null empty), as the Burst starts (after any arrangement). */
  before: (number | null)[];
  after: (number | null)[];
  merges: { pair: number; lifts: number[] }[];
  highestEver: number;
  limit: number;
};

const slotTiers = (b: Board): (number | null)[] =>
  b.positions.flatMap((p) => (p.kind === "slot" ? [typeof p.sushi === "number" ? p.sushi : null] : []));

export type Result = {
  shape: string;
  policy: string;
  cap: string;
  hours: number;
  fuelGen: number;
  fuelSpent: number;
  fuelWasted: number;
  progress: number;
  cookProgress: number;
  liftProgress: number;
  cooks: number;
  merges: number;
  lifts: number;
  liftsAtOrBelowCook: number;
  moves: number;
  parkMoves: number;
  bestBurstCombo: number;
  knowledge: number;
  maxChain: number;
  chainsAt25: number;
  /** Cooks plus the Wind lifts that end at or below the Cook tier c*. */
  lowProgress: number;
  /** Lifts of sushi at c* or above, and their Progress. */
  highLifts: number;
  highLiftProgress: number;
  highest: number;
  /** Progress per unit of fuel generated over the second half. */
  late: number;
  lateLiftsPerCook: number;
  arrangeDrags: number;
  consolidateMerges: number;
  picks: number[];
  heldBursts: number;
  heldMerges: number;
  heldLifts: number;
  heldCombo: number;
};

export const simulate = (
  shape: Shape,
  policy: CookPolicy,
  windCap: number,
  hours: number,
  seed: number,
  width: number,
  onBurst?: (e: BurstEvent) => void
): Result => {
  const rand = rng(seed);
  const model = shape.model;
  const cStar = pickCookTier(model);
  let board = shape.board;
  let ctx: SushiContext = { ...shape.ctx, windCap, comboMeterOwned: false };
  const start = boardProgress(board);
  let t = 0;
  let fuel = model.fuelCap;
  let fuelGen = 0;
  let fuelSpent = 0;
  let fuelWasted = 0;
  const r = {
    cooks: 0, merges: 0, lifts: 0, liftsAtOrBelowCook: 0, moves: 0, parkMoves: 0,
    cookProgress: 0, liftProgress: 0, bestBurstCombo: 0, knowledge: 0, maxChain: 0, chainsAt25: 0,
    lowProgress: 0, highLifts: 0, highLiftProgress: 0,
    picks: [] as number[],
    arrangeDrags: 0, consolidateMerges: 0, heldBursts: 0, heldMerges: 0, heldLifts: 0, heldCombo: 0,
  };
  let fillIndex = 0;
  let warmProgress: number | null = null;
  let warmFuel = 0;
  let warmLifts = 0;
  let warmCooks = 0;
  const budget = { depth: 8, width };
  const creation = (tier: number) => {
    if (shape.worth && shape.exp) r.knowledge += shape.exp * shape.worth(tier);
  };

  while (t < hours) {
    // Wake when fuel covers the next Cook (Auto's cadence), 1-60 min.
    const at = firstEmpty(board);
    const nextTier = at >= 0 ? policy.tier(board, at, fillIndex, cStar) : cStar;
    const need = Math.max(0, fuelCost(nextTier) - fuel);
    let dt = Math.min(1, Math.max(1 / 60, need / fuelGen_(shape, board)));
    if (at < 0) dt = Math.max(dt, 1 / 60);
    dt = Math.min(dt, hours - t);
    if (warmProgress === null && t >= hours / 2) {
      warmProgress = boardProgress(board);
      warmFuel = fuelGen;
      warmLifts = r.lifts;
      warmCooks = r.cooks;
    }
    t += dt;
    const add = fuelGen_(shape, board) * dt;
    fuelGen += add;
    const room = model.fuelCap - fuel;
    if (add > room) fuelWasted += add - room;
    fuel = Math.min(model.fuelCap, fuel + add);

    for (let round = 0; round < 50; round++) {
      // Cook round.
      for (;;) {
        const e = firstEmpty(board);
        if (e < 0) break;
        const tier = Math.max(1, policy.tier(board, e, fillIndex, cStar));
        const cost = fuelCost(tier);
        if (fuel < cost) break;
        fuel -= cost;
        fuelSpent += cost;
        const made = Math.min(64, tier + (rand() < shape.bonusPct / 100 ? 1 : 0));
        board = withSushi(board, new Map([[e, made]]));
        r.cooks++;
        r.cookProgress += sushiProgress(made);
        r.lowProgress += sushiProgress(made);
        creation(made);
        fillIndex++;
      }
      if (policy.hold && emptySlots(board) > 0) break;
      const held = policy.hold && round === 0;
      if (held && policy.arrange) {
        const a = arrangeBoard(board, ctx, policy.arrange);
        board = a.board;
        r.arrangeDrags += a.drags;
      }
      const burstObjective = (b: Board, f: number) =>
        objectiveFor(policy.pushTier ? "push-tier" : "auto", { board: b, model, cookTier: cStar, fuel: policy.slotWorth ? 1e300 : f });
      if (held && policy.arrangeBest) {
        const objective = (b: Board) => burstObjective(b, fuel);
        let best = { board, drags: 0, gain: -Infinity, i: -1 };
        policy.arrangeBest.forEach((f, i) => {
          const a = arrangeBoard(board, ctx, f);
          let end = planBurst(a.board, ctx, objective, budget).board;
          for (let k = 1; k < (policy.forecastBursts ?? 1); k++) {
            // Park, Cook the Board full at the policy's Tier (no bonus), arrange the same way, Burst again.
            end = parkedLayout(end, model).board;
            for (let e = firstEmpty(end); e >= 0; e = firstEmpty(end))
              end = withSushi(end, new Map([[e, Math.max(1, policy.tier(end, e, 0, cStar))]]));
            end = planBurst(arrangeBoard(end, ctx, f).board, ctx, objective, budget).board;
          }
          const gain = (policy.arrangeByHighest ? highestOn(end) * 2 ** 70 : 0) + boardProgress(end);
          if (gain > best.gain) best = { ...a, gain, i };
        });
        board = best.board;
        r.arrangeDrags += best.drags;
        r.picks[best.i] = (r.picks[best.i] ?? 0) + 1;
      }
      // Burst round: plan until no step gains.
      const before = slotTiers(board);
      const mergeLog: { pair: number; lifts: number[] }[] = [];
      let made = 0;
      let combo = 0;
      let burstLifts = 0;
      for (let p = 0; p < 200; p++) {
        const res = plan(board, ctx, burstObjective(board, fuel), budget);
        if (res.kind !== "plan" || res.steps.length === 0) break;
        for (const s of res.steps) {
          if (s.kind === "merge") {
            mergeLog.push({ pair: s.creations[0]!.tier - 1, lifts: s.lifts.map((l) => l.from) });
            made++;
            combo += s.comboScore;
            for (const c of s.creations) creation(c.tier);
            r.maxChain = Math.max(r.maxChain, s.lifts.length);
            burstLifts += s.lifts.length;
            if (s.lifts.length >= 25) r.chainsAt25++;
            for (const l of s.lifts) {
              r.lifts++;
              if (l.from <= cStar) r.liftsAtOrBelowCook++;
              r.liftProgress += sushiProgress(l.from);
              if (l.from < cStar) r.lowProgress += sushiProgress(l.from);
              else {
                r.highLifts++;
                r.highLiftProgress += sushiProgress(l.from);
              }
            }
          } else r.moves++;
        }
        board = res.steps.at(-1)!.prediction;
        ctx = res.steps.at(-1)!.context;
      }
      if (held && policy.consolidate) {
        const c = consolidate(board, ctx);
        board = c.board;
        ctx = c.ctx;
        r.consolidateMerges += c.drags;
      }
      r.merges += made;
      if (held) onBurst?.({ t, before, after: slotTiers(board), merges: mergeLog, highestEver: ctx.highestTierEver, limit: tierLimit(ctx) });
      if (held && made > 0) {
        r.heldBursts++;
        r.heldMerges += made;
        r.heldLifts += burstLifts;
        r.heldCombo += combo;
      }
      r.bestBurstCombo = Math.max(r.bestBurstCombo, combo);
      if (made > 0) fillIndex = 0;
      if (made === 0) break;
    }
    if (policy.park) {
      const parked = parkedLayout(board, model).board;
      parked.positions.forEach((p, i) => {
        const q = board.positions[i]!;
        if (p.kind === "slot" && q.kind === "slot" && p.sushi !== q.sushi && p.sushi !== null) r.parkMoves++;
      });
      board = parked;
    }
  }
  return {
    shape: shape.name,
    policy: policy.name,
    cap: windCap > 100 ? "no cap" : `cap ${windCap}`,
    hours,
    fuelGen,
    fuelSpent,
    fuelWasted,
    progress: boardProgress(board) - start,
    late: (boardProgress(board) - (warmProgress ?? start)) / (fuelGen - warmFuel),
    lateLiftsPerCook: (r.lifts - warmLifts) / Math.max(1, r.cooks - warmCooks),
    highest: highestOn(board),
    ...r,
  };
};

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

const sampleShape = (): Shape => {
  const station = parseSushiStation(sampleSave)!;
  const sushi = JSON.parse((sampleSave as { data: { Sushi: string } }).data.Sushi) as number[][];
  const board = boardFromSave({ tiers: sushi[0]!, plates: sushi[1]!, fires: sushi[3]! });
  const ctx = contextFromSave({ upgrades: sushi[2]!, discovery: sushi[5]! }, board);
  const model = stationModelFromSave(station);
  const totals = knowledgeBonusTotals(station.rawSushiData);
  const km = knowledgeModelFromSave(station);
  return {
    name: "sample",
    board,
    ctx,
    model,
    gen: model.fuelGenBase,
    bonusPct: upgradeQTY(SUSHI_UPGRADE.qualityFreshness, station.upgradeLevels) + (totals[2] ?? 0),
    worth: km.worth,
    exp: km.expPerCreation(false),
  };
};

/** Same fuel shape as the Sample (cap 2.7 Cooks, generation 9.5 Cooks/h at the Cook tier). */
const fuelLike = (maxCookTier: number) => {
  const c = fuelCost(maxCookTier);
  return { fuelCap: c * 2.68, gen: c * 9.46 };
};

const shiftBoard = (b: Board, by: number, top: number): Board => ({
  ...b,
  positions: b.positions.map((p) =>
    p.kind === "slot" && typeof p.sushi === "number"
      ? { ...p, sushi: Math.min(top, p.sushi + by) }
      : p
  ),
});

const lateShape = (): Shape => {
  const s = sampleShape();
  const maxCook = 42;
  const f = fuelLike(maxCook);
  return {
    name: "late",
    board: shiftBoard(s.board, 3, 63),
    ctx: { ...s.ctx, highestTierEver: 63 },
    model: { ...s.model, maxCookTier: maxCook, fuelCap: f.fuelCap },
    gen: f.gen,
    bonusPct: 90,
  };
};

/** #274: `early:<owned Slots>:<highest Tier ever>:<max Cook tier>`; the #271 early shape is early:30:18:10. */
const earlyShape = (slots = 30, highest = 18, maxCook = 10): Shape => {
  const f = fuelLike(maxCook);
  // 30 Slots (rows 0-1), Hot Plates on the first 5 columns; a fresh Board after buying the Wind.
  const positions = Array.from({ length: POSITIONS }, (_, i) =>
    i < slots
      ? ({ kind: "slot", plate: i % COLUMNS < 5 ? 1 : 0, sushi: null } as const)
      : ({ kind: "locked" } as const)
  );
  const start = [18, 16, 15, 13, 12, 11, 11, 10, 10, 9].map((t) => Math.max(1, t + highest - 18)).slice(0, slots);
  const board: Board = {
    fires: Array.from({ length: COLUMNS }, () => -1),
    positions: positions.map((p, i) => (p.kind === "slot" && start[i] !== undefined ? { ...p, sushi: start[i]! } : p)),
  };
  return {
    name: slots === 30 && highest === 18 && maxCook === 10 ? "early" : `early:${slots}:${highest}:${maxCook}`,
    board,
    ctx: defaultContext(highest, { wind: true, comboMeter: false }),
    model: {
      maxCookTier: maxCook,
      fuelCap: f.fuelCap,
      fuelGenBase: f.gen,
      slotEffectBase: 1,
      fireEffectBase: 1,
      firesOwned: [0],
    },
    gen: f.gen,
    bonusPct: 5,
  };
};

export const SHAPES: Record<string, () => Shape> = {
  sample: sampleShape,
  early: () => earlyShape(),
  late: lateShape,
};

// ---------------------------------------------------------------------------
// Policies
// ---------------------------------------------------------------------------

const fixed = (k: number, hold: boolean, park = true): CookPolicy => ({
  name: `${hold ? "hold" : "merge"}, Cook c*-${k}${park ? "" : ", no park"}`,
  tier: (_b, _a, _n, c) => c - k,
  hold,
  park,
});

/** (c) staircase: each Cook one Tier under its left neighbour, floor c*-k; at the floor or no left neighbour, c*. */
const stair = (k: number, hold: boolean, park: boolean): CookPolicy => ({
  name: `${hold ? "hold" : "merge"}, staircase to c*-${k}${park ? "" : ", no park"}`,
  tier: (b, at, _n, c) => {
    const left = leftOf(b, at);
    const want = left - 1;
    return want >= c - k && want <= c ? want : c;
  },
  hold,
  park,
});

/** (d) mixed: a repeating pattern of offsets below c* within one fill. */
const mixed = (pattern: number[], hold: boolean, park: boolean): CookPolicy => ({
  name: `${hold ? "hold" : "merge"}, mixed [${pattern.map((k) => `c*-${k}`).join(",")}]${park ? "" : ", no park"}`,
  tier: (_b, _a, n, c) => c - pattern[n % pattern.length]!,
  hold,
  park,
});

const arranged = (base: CookPolicy, name: string, f: (t: number[]) => number[]): CookPolicy => ({
  ...base,
  name: `${base.name}, arranged ${name}`,
  arrange: f,
});

export const POLICIES: CookPolicy[] = [
  fixed(0, false), // 0 (a) today
  fixed(0, true), // 1 (b) today's Cook tier, fill then Burst (parks each Cycle, as Auto's Record hold)
  fixed(2, false), // 2
  fixed(4, false), // 3
  fixed(8, false), // 4
  fixed(2, true), // 5
  fixed(4, true), // 6
  stair(8, true, false), // 7 (c)
  stair(16, true, false), // 8 (c)
  mixed([0, 0, 1, 2, 3], true, false), // 9 (d)
  fixed(1, true), // 10
  fixed(0, true, false), // 11
  fixed(6, true), // 12
  fixed(8, true), // 13
  fixed(3, true), // 14
  arranged(fixed(4, true), "descending", descending), // 15
  arranged(fixed(4, true), "sawtooth", sawtooth), // 16
  arranged(fixed(0, true), "descending", descending), // 17
  arranged(fixed(0, true), "sawtooth", sawtooth), // 18
  { ...fixed(4, true), name: "hold, Cook c*-4, arranged by forecast", arrangeBest: [(t) => t, descending, sawtooth] }, // 19
  { ...fixed(0, true), name: "hold, Cook c*-0, arranged by forecast", arrangeBest: [(t) => t, descending, sawtooth] }, // 20
  { ...fixed(4, true), name: "hold, Cook c*-4, arranged by forecast, highest Tier first", arrangeBest: [(t) => t, descending, sawtooth], arrangeByHighest: true }, // 21
  // #274
  { ...fixed(4, true), name: "hold, Cook c*-4, arranged by forecast over 2 Bursts", arrangeBest: [(t) => t, descending, sawtooth], forecastBursts: 2 }, // 22
  { ...fixed(4, true), name: "hold, Cook c*-4, arranged by forecast over 3 Bursts", arrangeBest: [(t) => t, descending, sawtooth], forecastBursts: 3 }, // 23
  { ...fixed(4, true), name: "hold, Cook c*-4, consolidate above the limit", consolidate: true }, // 24
  { ...fixed(4, true), name: "hold, Cook c*-4, arranged by forecast, consolidate above the limit", arrangeBest: [(t) => t, descending, sawtooth], consolidate: true }, // 25
  { ...fixed(4, true), name: "hold, Cook c*-4, freed Slots valued", slotWorth: true }, // 26
  { ...fixed(4, true), name: "hold, Cook c*-4, Burst for Push tier", pushTier: true }, // 27
  { ...arranged(fixed(4, true), "sawtooth", sawtooth), name: "hold, Cook c*-4, arranged sawtooth, consolidate above the limit", consolidate: true }, // 28
];

const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
};

if (import.meta.main) {
  // bun sim.ts <shape> <policy index> <cap> [hours] [seeds] [width]
  const name = process.argv[2]!;
  const pi = Number(process.argv[3]);
  const cap = Number(process.argv[4] ?? 25);
  const hours = Number(process.argv[5] ?? 24);
  const seeds = Number(process.argv[6] ?? 6);
  const width = Number(process.argv[7] ?? 16);
  const shape = name.startsWith("early:")
    ? (earlyShape as (...a: number[]) => Shape)(...name.split(":").slice(1).map(Number))
    : SHAPES[name]!();
  const policy = POLICIES[pi]!;
  const cStar = pickCookTier(shape.model);
  const unit = sushiProgress(cStar) / fuelCost(cStar); // Progress per fuel of a bare c* Cook
  const runs = Array.from({ length: seeds }, (_, s) => simulate(shape, policy, cap, hours, s + 1, width));
  const per = (f: (x: Result) => number) => runs.map(f);
  const out = {
    shape: name,
    policy: policy.name,
    index: pi,
    cap,
    hours,
    seeds,
    width,
    cStar,
    // Headline: Progress per unit of fuel generated, in bare c* Cooks (1 = a c* Cook with no bonus, no lifts)
    perFuelMedian: median(per((x) => x.progress / x.fuelGen / unit)),
    perFuelSeeds: per((x) => x.progress / x.fuelGen / unit),
    secondHalfPerFuelMedian: median(per((x) => x.late / unit)),
    // Well-behaved part: Cooks and the lifts that end at or below c*, per unit of fuel
    lowPerFuel: median(per((x) => x.lowProgress / x.fuelGen / unit)),
    lowPerFuelSeeds: per((x) => x.lowProgress / x.fuelGen / unit),
    liftsPerCook: median(per((x) => x.lifts / Math.max(1, x.cooks))),
    lowLiftsPerCook: median(per((x) => (x.lifts - x.highLifts) / Math.max(1, x.cooks))),
    highLiftsPerHour: median(per((x) => x.highLifts / x.hours)),
    log2HighLiftProgressPerHour: median(per((x) => Math.log2(Math.max(1, x.highLiftProgress / x.hours)))),
    cooksPerHour: median(per((x) => x.cooks / x.hours)),
    mergesPerHour: median(per((x) => x.merges / x.hours)),
    dragsPerHour: median(per((x) => (x.merges + x.moves + x.parkMoves) / x.hours)),
    wastePct: median(per((x) => (100 * x.fuelWasted) / x.fuelGen)),
    bestBurstCombo: median(per((x) => x.bestBurstCombo)),
    maxChain: Math.max(...per((x) => x.maxChain)),
    chainsAt25: per((x) => x.chainsAt25).reduce((a, b) => a + b, 0),
    knowledge: median(per((x) => x.knowledge)),
    highestEnd: median(per((x) => x.highest)),
    heldBurstsPerHour: median(per((x) => x.heldBursts / x.hours)),
    heldLiftsPerMerge: median(per((x) => x.heldLifts / Math.max(1, x.heldMerges))),
    heldMergesPerBurst: median(per((x) => x.heldMerges / Math.max(1, x.heldBursts))),
    heldComboPerBurst: median(per((x) => x.heldCombo / Math.max(1, x.heldBursts))),
    picks: runs.map((x) => x.picks),
    arrangeDragsPerBurst: median(per((x) => x.arrangeDrags / Math.max(1, x.heldBursts))),
    consolidateMergesPerBurst: median(per((x) => x.consolidateMerges / Math.max(1, x.heldBursts))),
  };
  console.log(JSON.stringify(out));
}
