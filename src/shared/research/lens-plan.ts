/**
 * Where the Lenses should go (#410, ADR 0056): the most Research EXP per hour
 * now plus what the Insight gained per hour is worth over the next 30 days.
 * Pure and on plain data, for a worker (ADR 0014): a forecast plans 30 times.
 */
import type { LensKind } from "@/types/research";
import {
  expPerHour,
  insightPerHour,
  insightToNextLevel,
  lensesPerObservation,
  lensSum,
  lensValues,
  neighbours,
  openObservations,
  type OutsideMultiplier,
  playForward,
  type PlacedLens,
  type ResearchAccount,
  type ResearchBonus,
} from "./rules";
import { OBSERVATIONS } from "./tables";

/** How far ahead a plan looks. */
export const HORIZON_DAYS = 30;
const HORIZON_HOURS = HORIZON_DAYS * 24;
/** Paid hours until the Lenses are planned again. */
export const PLAN_EVERY_HOURS = 24;
/** The least gain worth a new layout, as a share. */
export const LEAST_GAIN = 0.001;
/** Kaleidoscope layouts one search tries before it settles for the best so
 *  far. A count, not a time: the same input gives the same plan anywhere.
 *  Made-up accounts at levels 70 to 140 with every Observation found needed
 *  at most 143; the limit would take about 2 s. */
export const LAYOUT_LIMIT = 20_000;
/** The same for each of the many searches that value an Insight level, which
 *  needed at most 65. */
const WORTH_LAYOUT_LIMIT = 500;
/** Insight levels ahead that a plan looks at on one Observation. */
const LEVELS_AHEAD = 8;

// ── The search ──────────────────────────────────────────────────────────────

type Counts = Record<LensKind, number>;

/** An Observation a Lens may be put on. */
type Place = {
  observation: number;
  /** Lenses that fit beside those that cannot be moved. */
  room: number;
  /** The usable Observations beside it, as indexes into the places. */
  beside: number[];
  /** The Lenses on it now, by kind. */
  now: Counts;
};

type Search = {
  places: readonly Place[];
  /** What one Lens is worth on each place, before Kaleidoscopes. */
  glass: readonly number[];
  monocle: readonly number[];
  share: number;
  lenses: Counts;
  /** What a Lens that stays counts on top, to settle equal layouts. */
  stay: number;
  limit: number;
  /** Kaleidoscopes to try first, as indexes into the places. */
  first?: readonly number[];
};

type Found = {
  value: number;
  /** Lenses by place. */
  glasses: number[];
  monocles: number[];
  kaleidoscopes: number[];
  /** Nothing better exists. */
  proven: boolean;
  tried: number;
};

/** The most `count` Lenses of one kind can give, with the room to themselves. */
const fill = (
  values: ArrayLike<number>,
  room: ArrayLike<number>,
  count: number
): number => {
  // The best values so far, the largest first, each with its room.
  const best: number[] = [];
  const rooms: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const value = values[i] as number;
    const free = room[i] as number;
    if (value <= 0 || free <= 0) {
      continue;
    }
    let at = best.length;
    while (at > 0 && (best[at - 1] as number) < value) {
      at--;
    }
    if (at < count) {
      best.splice(at, 0, value);
      rooms.splice(at, 0, free);
      if (best.length > count) {
        best.pop();
        rooms.pop();
      }
    }
  }
  let left = count;
  let total = 0;
  for (let i = 0; i < best.length && left > 0; i++) {
    const take = Math.min(left, rooms[i] as number);
    total += take * (best[i] as number);
    left -= take;
  }
  return total;
};

const zeros = (size: number): number[] => Array.from({ length: size }, () => 0);

/**
 * The best layout of the Lenses. It goes through the Kaleidoscope layouts,
 * the places that strengthen most first, and leaves out every branch that
 * cannot beat the best so far. For each layout left the other two kinds share
 * the room that remains, worked out exactly.
 */
const search = (task: Search): Found => {
  const { places, share, lenses, stay, limit } = task;
  const size = places.length;
  const room = places.map((place) => place.room);
  const kaleidoscopes = zeros(size);
  const beside = zeros(size);
  const glass = new Float64Array(size);
  const monocle = new Float64Array(size);
  const { magnifyingGlass, opticalMonocle, kaleidoscope } = lenses;
  const withMonocles =
    opticalMonocle > 0 && task.monocle.some((value) => value > 0);
  const stayTotal = stay * (magnifyingGlass + opticalMonocle + kaleidoscope);

  /** The most one Kaleidoscope on a place can add, whatever lies beside it. */
  const adds = places.map(({ beside: around }) => {
    const rooms = around.map((i) => (places[i] as Place).room);
    const of = (values: readonly number[], count: number) =>
      fill(
        around.map((i) => values[i] as number),
        rooms,
        count
      );
    return (
      share *
      (of(task.glass, magnifyingGlass) +
        (withMonocles ? of(task.monocle, opticalMonocle) : 0))
    );
  });
  const order = places
    .map((_, i) => i)
    .sort((a, b) => (adds[b] as number) - (adds[a] as number) || a - b);

  const best: Found = {
    value: -1,
    glasses: zeros(size),
    monocles: zeros(size),
    kaleidoscopes: zeros(size),
    proven: true,
    tried: 0,
  };

  const strengthen = () => {
    for (let i = 0; i < size; i++) {
      const factor = 1 + share * (beside[i] as number);
      glass[i] = (task.glass[i] as number) * factor;
      monocle[i] = withMonocles ? (task.monocle[i] as number) * factor : 0;
    }
  };

  const put = (i: number, by: 1 | -1) => {
    kaleidoscopes[i] = (kaleidoscopes[i] as number) + by;
    room[i] = (room[i] as number) - by;
    for (const near of (places[i] as Place).beside) {
      beside[near] = (beside[near] as number) + by;
    }
  };

  /** Shares the room left between the Glasses and the Monocles. */
  const shareRoom = () => {
    const width = opticalMonocle + 1;
    const states = (magnifyingGlass + 1) * width;
    let current = new Float64Array(states).fill(-1);
    current[0] = 0;
    const taken: Uint8Array[] = [];
    for (let i = 0; i < size; i++) {
      const { now } = places[i] as Place;
      const free = room[i] as number;
      const next = current.slice();
      const took = new Uint8Array(states);
      for (let g = 0; g <= Math.min(free, magnifyingGlass); g++) {
        for (let m = 0; m <= Math.min(free - g, opticalMonocle); m++) {
          if (g + m === 0) {
            continue;
          }
          const value =
            g * (glass[i] as number) +
            m * (monocle[i] as number) +
            stay *
              (Math.min(g, now.magnifyingGlass) +
                Math.min(m, now.opticalMonocle));
          for (let a = g; a <= magnifyingGlass; a++) {
            for (let b = m; b <= opticalMonocle; b++) {
              const before = current[(a - g) * width + b - m] as number;
              const at = a * width + b;
              if (before >= 0 && before + value > (next[at] as number)) {
                next[at] = before + value;
                // At most 4 of a kind fit, so three bits hold one.
                took[at] = (g << 3) | m;
              }
            }
          }
        }
      }
      current = next;
      taken.push(took);
    }
    let end = 0;
    for (let at = 1; at < states; at++) {
      if ((current[at] as number) > (current[end] as number)) {
        end = at;
      }
    }
    return { value: current[end] as number, end, taken, width };
  };

  const consider = () => {
    const kept =
      stay *
      places.reduce(
        (total, { now }, i) =>
          total + Math.min(now.kaleidoscope, kaleidoscopes[i] as number),
        0
      );
    const { value, end, taken, width } = shareRoom();
    if (value + kept <= best.value) {
      return;
    }
    best.value = value + kept;
    best.kaleidoscopes = kaleidoscopes.slice();
    let at = end;
    for (let i = size - 1; i >= 0; i--) {
      const took = (taken[i] as Uint8Array)[at] as number;
      const [g, m] = [took >> 3, took & 7];
      best.glasses[i] = g;
      best.monocles[i] = m;
      at -= g * width + m;
    }
  };

  /** What no layout with these Kaleidoscopes, and no more, can beat. */
  const bound = (): number => {
    strengthen();
    return (
      fill(glass, room, magnifyingGlass) +
      (withMonocles ? fill(monocle, room, opticalMonocle) : 0) +
      stayTotal
    );
  };

  const go = (from: number, left: number) => {
    if (best.tried >= limit) {
      best.proven = false;
      return;
    }
    best.tried++;
    const without = bound();
    if (without > best.value) {
      consider();
    }
    if (left === 0) {
      return;
    }
    for (let k = from; k < size; k++) {
      const i = order[k] as number;
      if (without + left * (adds[i] as number) <= best.value) {
        return;
      }
      if ((room[i] as number) > 0) {
        put(i, 1);
        go(k, left - 1);
        put(i, -1);
      }
    }
  };

  if (task.first) {
    for (const i of task.first) {
      put(i, 1);
    }
    bound();
    consider();
    for (const i of task.first) {
      put(i, -1);
    }
  }
  go(0, kaleidoscope);
  return best;
};

// ── The account as the search sees it ───────────────────────────────────────

export type LensPlanInput = {
  account: ResearchAccount;
  multiplier: OutsideMultiplier;
};

const KINDS = [
  "magnifyingGlass",
  "opticalMonocle",
  "kaleidoscope",
] as const satisfies readonly LensKind[];

const placesOf = (account: ResearchAccount): Place[] => {
  const usable = OBSERVATIONS.slice(0, openObservations(account)).flatMap(
    ({ level }, o) =>
      account.observations[o]?.found && account.level >= level ? [o] : []
  );
  const on = (o: number, kind: LensKind | null): number =>
    account.lenses.filter(
      (lens) => lens.observation === o && lens.kind === kind
    ).length;
  return usable.map((o) => ({
    observation: o,
    room: Math.max(0, lensesPerObservation(account.level) - on(o, null)),
    beside: neighbours(o)
      .map((near) => usable.indexOf(near))
      .filter((i) => i >= 0),
    now: {
      magnifyingGlass: on(o, "magnifyingGlass"),
      opticalMonocle: on(o, "opticalMonocle"),
      kaleidoscope: on(o, "kaleidoscope"),
    },
  }));
};

const countKinds = ({ lenses }: ResearchAccount): Counts => {
  const of = (kind: LensKind): number =>
    lenses.filter((lens) => lens.kind === kind).length;
  return {
    magnifyingGlass: of("magnifyingGlass"),
    opticalMonocle: of("opticalMonocle"),
    kaleidoscope: of("kaleidoscope"),
  };
};

// ── What Insight is worth ───────────────────────────────────────────────────

/** `values` of the open Observations, by place. */
const byPlace = (
  places: readonly Place[],
  values: readonly number[]
): number[] => places.map(({ observation }) => values[observation] ?? 0);

/**
 * The Research EXP that one Insight EXP on each Observation adds until the
 * end of the time looked ahead. A level is valued with the Glasses and
 * Kaleidoscopes placed again for it: with today's, an Observation without a
 * Glass would never get a Monocle and so never earn a Glass.
 */
export const insightWorth = ({
  account,
  multiplier,
}: LensPlanInput): { worth: number[]; proven: boolean } => {
  const worth = OBSERVATIONS.map(() => 0);
  let proven = true;
  const places = placesOf(account);
  const lenses = countKinds(account);
  if (lenses.opticalMonocle === 0 || lenses.magnifyingGlass === 0) {
    return { worth, proven };
  }
  const { monocle, kaleidoscopeShare } = lensValues(account, multiplier).value;
  const bestRate = (
    of: ResearchAccount,
    first?: readonly number[]
  ): { value: number; first: number[] } => {
    const values = lensValues(of, multiplier).value;
    const found = search({
      places,
      glass: byPlace(places, values.glass),
      monocle: places.map(() => 0),
      share: values.kaleidoscopeShare,
      lenses: { ...lenses, opticalMonocle: 0 },
      stay: 0,
      limit: WORTH_LAYOUT_LIMIT,
      first,
    });
    proven &&= found.proven;
    return {
      value: found.value,
      first: found.kaleidoscopes.flatMap((n, i) =>
        Array.from({ length: n }, () => i)
      ),
    };
  };
  const now = bestRate(account);
  // A level is reached by two Monocles, or as many as fit on one Observation,
  // between two Kaleidoscopes.
  const pace =
    monocle *
    Math.min(2, lenses.opticalMonocle, lensesPerObservation(account.level)) *
    (1 + kaleidoscopeShare * Math.min(2, lenses.kaleidoscope));
  for (const { observation: o } of places) {
    const { insightLevel, insightExp } = account.observations[o] ?? {
      insightLevel: 0,
      insightExp: 0,
    };
    let cost = -insightExp;
    let { first } = now;
    for (let levels = 1; levels <= LEVELS_AHEAD; levels++) {
      cost += insightToNextLevel(o, insightLevel + levels - 1);
      const hours = Math.max(0, cost) / pace;
      if (hours >= HORIZON_HOURS) {
        break;
      }
      const then = bestRate(
        {
          ...account,
          observations: account.observations.map((observation, i) =>
            i === o
              ? { ...observation, insightLevel: insightLevel + levels }
              : observation
          ),
        },
        first
      );
      ({ first } = then);
      // A level that comes sooner than the next plan still takes its Monocle
      // until then.
      const spent = Math.max(cost, pace * PLAN_EVERY_HOURS);
      worth[o] = Math.max(
        worth[o] as number,
        ((then.value - now.value) * (HORIZON_HOURS - hours)) / spent
      );
    }
  }
  return { worth, proven };
};

// ── The plans ───────────────────────────────────────────────────────────────

export type LensPlan = {
  /** Every Lens where it should lie; the present layout when nothing is
   *  worth a move. */
  lenses: PlacedLens[];
  /** Lenses that change their place. */
  moves: number;
  /** The change of Research EXP per hour at once, as a share; null when
   *  nothing is earned now. */
  atOnce: number | null;
  /** False when the search stopped at its limit. */
  proven: boolean;
};

export type LensPlans = {
  /** Research Auto's: the most Research EXP over 30 days. */
  invest: LensPlan;
  /** The one-use `lenses` mode's: the most Research EXP per hour today, and
   *  only the Monocles are placed for later. */
  once: LensPlan;
  /** Bonuses counted as 0 that the gain at once rests on. A forecast names
   *  those that count over time. */
  missing: ResearchBonus[];
};

/** So much more a Glass counts than a Monocle in the one-use rule. */
const TODAY_FIRST = 1e6;

/** How many Lenses of `after` do not lie where one of their kind lay. */
export const lensMoves = (
  before: readonly PlacedLens[],
  after: readonly PlacedLens[]
): number => {
  const left = before.map(({ kind, observation }) => `${kind} ${observation}`);
  return after.filter(({ kind, observation }) => {
    const at = left.indexOf(`${kind} ${observation}`);
    if (at >= 0) {
      left.splice(at, 1);
    }
    return at < 0;
  }).length;
};

/** The layout found, with the Lenses it had no use for where they lie, or
 *  where there is room when they lie on no Observation or their place is
 *  taken. */
const layoutOf = (
  account: ResearchAccount,
  places: readonly Place[],
  lenses: Counts,
  found: Found
): PlacedLens[] => {
  const counts = {
    magnifyingGlass: found.glasses.slice(),
    opticalMonocle: found.monocles.slice(),
    kaleidoscope: found.kaleidoscopes.slice(),
  };
  const free = (i: number): number =>
    (places[i] as Place).room -
    KINDS.reduce((total, kind) => total + (counts[kind][i] as number), 0);
  const unplaced: PlacedLens[] = [];
  for (const kind of KINDS) {
    const add = (i: number) => {
      counts[kind][i] = (counts[kind][i] as number) + 1;
      left--;
    };
    let left =
      lenses[kind] - counts[kind].reduce((total, count) => total + count, 0);
    places.forEach(({ now }, i) => {
      while (
        left > 0 &&
        free(i) > 0 &&
        (counts[kind][i] as number) < now[kind]
      ) {
        add(i);
      }
    });
    for (let i = 0; i < places.length && left > 0; i++) {
      while (left > 0 && free(i) > 0) {
        add(i);
      }
    }
    for (; left > 0; left--) {
      unplaced.push({ kind, observation: null });
    }
  }
  return [
    ...places.flatMap(({ observation }, i) =>
      KINDS.flatMap((kind) =>
        Array.from({ length: counts[kind][i] as number }, () => ({
          kind,
          observation,
        }))
      )
    ),
    ...unplaced,
    ...account.lenses.filter(({ kind }) => kind === null),
  ];
};

/** The Lenses where they lie, and each that lies on no Observation where
 *  `score` is highest; one without a free place stays (#757). */
export const withLoosePlaced = (
  account: ResearchAccount,
  score: (lenses: readonly PlacedLens[]) => number
): PlacedLens[] => {
  const placed: PlacedLens[] = account.lenses.map(({ kind, observation }) => ({
    kind,
    observation,
  }));
  for (const [slot, { kind, observation }] of account.lenses.entries()) {
    if (kind === null || observation !== null) {
      continue;
    }
    let best = -Infinity;
    let at: number | null = null;
    for (const place of placesOf({ ...account, lenses: placed })) {
      const lying = KINDS.reduce((sum, one) => sum + place.now[one], 0);
      if (lying >= place.room) {
        continue;
      }
      const value = score(
        placed.map((lens, i) =>
          i === slot ? { kind, observation: place.observation } : lens
        )
      );
      if (value > best) {
        best = value;
        at = place.observation;
      }
    }
    placed[slot] = { kind, observation: at };
  }
  return placed;
};

const gain = (after: number, before: number): number | null =>
  before > 0 ? after / before - 1 : null;

/** Whether a change is worth a move; from nothing, anything is. */
const worthMoving = (change: number | null, after: number): boolean =>
  change === null ? after > 0 : change >= LEAST_GAIN;

/**
 * The score of ADR 0056 with the Lenses placed best for it: Research EXP per
 * hour now plus what the Insight gained per hour is worth over 30 days.
 */
export const bestLensScore = ({
  account,
  multiplier,
}: LensPlanInput): { value: number; proven: boolean } => {
  const places = placesOf(account);
  const values = lensValues(account, multiplier).value;
  const { worth, proven } = insightWorth({ account, multiplier });
  const found = search({
    places,
    glass: byPlace(places, values.glass),
    monocle: byPlace(
      places,
      worth.map((value) => value * values.monocle)
    ),
    share: values.kaleidoscopeShare,
    lenses: countKinds(account),
    stay: 0,
    limit: LAYOUT_LIMIT,
  });
  return { value: found.value, proven: proven && found.proven };
};

/** Both Lens plans of an account. */
export const planLenses = (
  { account: given, multiplier }: LensPlanInput,
  limit = LAYOUT_LIMIT
): LensPlans => {
  // The Research screen is open while Lenses move, so its totals are counted
  // anew.
  const { counted: _, ...account } = given;
  const places = placesOf(account);
  const lenses = countKinds(account);
  const values = lensValues(account, multiplier).value;
  const { worth, proven } = insightWorth({ account, multiplier });

  const measure = (layout: readonly PlacedLens[]) => {
    const placed = { ...account, lenses: layout };
    const rate = expPerHour(placed, multiplier).value;
    const later = insightPerHour(placed).value.reduce(
      (total, insight, o) => total + insight * (worth[o] ?? 0),
      0
    );
    return { rate, score: rate + later };
  };
  const now = measure(account.lenses);
  const best = (weight: number) => {
    const glass = byPlace(places, values.glass).map((value) => value * weight);
    const monocle = byPlace(
      places,
      worth.map((value) => value * values.monocle)
    );
    const found = search({
      places,
      glass,
      monocle,
      share: values.kaleidoscopeShare,
      lenses,
      stay: Math.max(0, ...glass, ...monocle) * (1e-8 / weight),
      limit,
    });
    const layout = layoutOf(account, places, lenses, found);
    const after = measure(layout);
    const atOnce = gain(after.rate, now.rate);
    return {
      atOnce,
      drops: after.rate < now.rate * (1 - 1e-9),
      ratePays: worthMoving(atOnce, after.rate),
      scorePays: worthMoving(gain(after.score, now.score), after.score),
      plan: {
        lenses: layout,
        moves: lensMoves(account.lenses, layout),
        atOnce,
        proven: proven && found.proven,
      },
    };
  };
  // A Lens on no Observation earns nothing, so it is placed however little it
  // gives.
  const isLoose = account.lenses.some(
    ({ kind, observation }) => kind !== null && observation === null
  );
  const orStay = (plan: LensPlan, move: boolean): LensPlan => {
    if (move && plan.moves > 0) {
      return plan;
    }
    const layout = isLoose
      ? withLoosePlaced(account, (list) => measure(list).score)
      : [...account.lenses];
    return {
      lenses: layout,
      moves: lensMoves(account.lenses, layout),
      atOnce: gain(isLoose ? measure(layout).rate : now.rate, now.rate),
      proven: plan.proven,
    };
  };

  const invest = best(1);
  const once = best(TODAY_FIRST);
  return {
    invest: orStay(invest.plan, invest.scorePays),
    once: orStay(once.plan, !once.drops && (once.ratePays || once.scorePays)),
    missing: lensSum(account).missing,
  };
};

// ── Playing a plan forward ──────────────────────────────────────────────────

/** One day played with the Lenses planned at its start. */
export type PlannedDay = {
  /** Research EXP. */
  earned: number;
  /** False when the search for its plan stopped at its limit. */
  proven: boolean;
  /** Bonuses counted as 0. */
  missing: ResearchBonus[];
};

/** An Observation found on the way: before the plan of `day`, 0 for the first. */
export type Find = { observation: number; day: number };

/** The account at the start of a day, with what is found by then. */
export const withFinds = (
  account: ResearchAccount,
  finds: readonly Find[],
  day: number
): ResearchAccount => {
  const found = new Set(
    finds.filter((find) => find.day <= day).map((find) => find.observation)
  );
  return found.size === 0
    ? account
    : {
        ...account,
        observations: account.observations.map((observation, o) =>
          found.has(o) ? { ...observation, found: true } : observation
        ),
      };
};

/** Each of the next `days` with the Lenses planned again every day: by
 *  Research Auto's plan, or by that of the one-use mode. */
export const playPlannedDays = (
  { account, multiplier }: LensPlanInput,
  days: number,
  {
    finds = [],
    by = "invest",
  }: { finds?: readonly Find[]; by?: "invest" | "once" } = {}
): PlannedDay[] => {
  // The Research screen opens every day, so its totals keep up.
  let { counted: _, ...now }: ResearchAccount = account;
  return Array.from({ length: days }, (_day, day) => {
    now = withFinds(now, finds, day);
    const { lenses, proven } = planLenses({ account: now, multiplier })[by];
    const { value, missing } = playForward(
      { ...now, lenses },
      multiplier,
      PLAN_EVERY_HOURS
    );
    now = value.account;
    return { earned: value.earned, proven, missing };
  });
};

/** Research EXP earned in `days` with the Lenses planned again every day. */
export const playPlanned = (input: LensPlanInput, days: number): number =>
  playPlannedDays(input, days).reduce((total, { earned }) => total + earned, 0);

/** What each plan changes of the Research EXP earned in 30 days, as a share;
 *  null when nothing is earned without it. */
export type LensForecast = {
  /** With the Lenses planned again every day. */
  invest: number | null;
  /** With the one-use layout placed today and then left alone. */
  once: number | null;
  /** Bonuses counted as 0 on the way. */
  missing: ResearchBonus[];
};

export const forecastLenses = (
  input: LensPlanInput,
  { once }: LensPlans
): LensForecast => {
  const leftAlone = (lenses: readonly PlacedLens[]) =>
    playForward({ ...input.account, lenses }, input.multiplier, HORIZON_HOURS);
  const asNow = leftAlone(input.account.lenses);
  return {
    invest: gain(playPlanned(input, HORIZON_DAYS), asNow.value.earned),
    once: gain(leftAlone(once.lenses).value.earned, asNow.value.earned),
    missing: asNow.missing,
  };
};

/**
 * The multiplier to plan with until the Additive part is measured: the parts
 * a plan can compute and nothing else in it (#370). `measured` is the
 * Research multiplier when two Saves gave it. Any gain over time that rests
 * on this is an estimate.
 */
export const assumedMultiplier = (
  account: ResearchAccount,
  measured: number | null
): OutsideMultiplier => {
  const alone = { otherAdditive: 0, otherFactors: 1 };
  const lenses = lensSum(account).value;
  return measured === null || lenses <= 0
    ? alone
    : {
        ...alone,
        otherFactors: (measured * lenses) / expPerHour(account, alone).value,
      };
};
