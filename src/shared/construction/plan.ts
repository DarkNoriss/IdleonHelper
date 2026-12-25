/**
 * The best Cog board and Side columns for a goal (ADR 0063), with the
 * characters seated first by a fixed rule (ADR 0066). The split of the
 * Side columns is counted out; the Cog board is searched by many short
 * annealing runs from the board as it lies. What adds too little for its drags
 * is taken back.
 *
 * For `auto` it plans once to measure how far the next Cog slot is, and again
 * when that is too far (ADR 0082).
 *
 * It takes seconds: run it in a worker (ADR 0014). It ends after a fixed number
 * of steps from a fixed seed, so the same Save gives the same plan at any load.
 */
import type { ConstructionSave } from "@/types/construction-save";
import { seeded } from "../seeded";
import { type CogDrag, type DragOrder, orderDrags } from "./cog-drags";
import {
  cogRules,
  type CogRules,
  countDrags,
  isMaker,
  makerAt,
} from "./cog-moves";
import {
  flagSlots,
  lockedCogSlots,
  openingHours,
  standingFlags,
} from "./cog-slots";
import { type CogTable, cogTable } from "./cog-table";
import {
  type AutoMeasure,
  autoWeights,
  type CogBoardGoal,
  type GoalWeights,
  goalScore,
  goalWeights,
  LEAST_GAIN,
  MEASURED_FOR,
  scoreRates,
} from "./goal";
import {
  BOARD_PLACES,
  type CogBoard,
  type ConstructionCogs,
  constructionCogs,
  EMPTY,
  excogiaOffset,
  EXCOGIA_OFFSETS,
  layCogs,
  type Rates,
  SIDE_FROM,
  SPARE_FROM,
} from "./rules";
import { seatCharacters } from "./seats";

export type CogPlan = {
  weights: GoalWeights;
  /** What the weights of `auto` were chosen by; null for another goal, and
   *  with nothing left for a Flag to open. */
  measured: AutoMeasure | null;
  /** The id on each place after the last drag, as in `ConstructionCogs.layout`.
   *  That of the board as it lies when no better one is worth its drags and
   *  every character is where it belongs. */
  layout: number[];
  /** The ids that lie on the board, in the Side columns and at the makers
   *  then: none of them is one to trash. */
  used: number[];
  /** In the order they are made. */
  drags: CogDrag[];
  /** The ids of characters that may leave their place and stay there, as no
   *  Spare place is known to be free for them to go through. */
  staying: number[];
  /** Of the whole goal, the weighted mean of the three rates: 0.3 is 30%.
   *  Below 0 when characters leave the board for the makers and the new board
   *  does not make up for it. */
  gain: number;
  now: Rates;
  planned: Rates;
};

export type PlanOptions = {
  account?: ConstructionCogs;
  /** Where the Cogs lie now, when the app knows better than the Save. */
  layout?: ArrayLike<number>;
  /** "board" leaves the Side columns and the makers as they are. */
  scope?: "all" | "board";
  /** The Flags stay on the Cog slots they stand on: the player moves them. */
  flagsStay?: boolean;
  /** Of each search. A plan takes at least one, and one more to see that
   *  nothing better comes of it. */
  steps?: number;
};

/** What a change must add to the goal for each of its drags: 0.05%. */
const LEAST_PER_DRAG = 0.0005;
/** Takes about 5 s on the supervisor's PC with the search that follows, and
 *  `auto` may plan twice. */
const STEPS = 1_000_000;
const RUNS = 40;
/** How many of the runs' boards are cleaned of useless drags and compared. */
const FINALISTS = 5;
const MOST_SEARCHES = 5;
/** How much of the goal a run gives up for a step, at its start and end. */
const HOT = 0.01;
const COLD = 3e-6;

export const planCogs = (
  save: ConstructionSave,
  goal: CogBoardGoal | GoalWeights,
  options: PlanOptions = {}
): CogPlan => {
  const { account = constructionCogs(save) } = options;
  const planFor = (weights: GoalWeights): CogPlan =>
    planByWeights(save, account, weights, options);
  if (goal !== "auto") {
    return planFor(typeof goal === "string" ? goalWeights(save, goal) : goal);
  }
  if (flagSlots(save).length === 0) {
    return planFor(autoWeights(null));
  }
  const first = planFor(MEASURED_FOR);
  const measured: AutoMeasure = {
    next: nextToOpen(
      save,
      layCogs(account, first.layout),
      options.flagsStay === true
    ),
    flaggyRate: first.planned.flaggyRate,
  };
  const weights = autoWeights(measured);
  return {
    ...(weights === MEASURED_FOR ? first : planFor(weights)),
    measured,
  };
};

/** The first Cog slot that opens at the rates of a board. A full one is not
 *  it: it needs nothing more, only the Cogs tab. */
const nextToOpen = (
  save: ConstructionSave,
  board: CogBoard,
  flagsStay: boolean
): AutoMeasure["next"] => {
  const standing = new Set(standingFlags(save));
  const slots = lockedCogSlots(save).filter(
    ({ slot }) => !flagsStay || standing.has(slot)
  );
  const full = new Set(
    slots.filter(({ filled, price }) => filled >= price).map(({ slot }) => slot)
  );
  let next: AutoMeasure["next"] = null;
  for (const [slot, hours] of openingHours(slots, board.flagRate)) {
    const days = hours / 24;
    // Without any Flaggy rate it never opens.
    if (!full.has(slot) && days < (next?.days ?? Number.POSITIVE_INFINITY)) {
      next = { slot, days };
    }
  }
  return next;
};

const planByWeights = (
  save: ConstructionSave,
  account: ConstructionCogs,
  weights: GoalWeights,
  options: PlanOptions
): CogPlan => {
  const { scope = "all", steps = STEPS } = options;
  const start = Int16Array.from(options.layout ?? account.layout);
  const score = goalScore(
    save,
    weights,
    options.flagsStay ? standingFlags(save) : undefined
  );
  const job: Job = { save, account, scope, steps, weights, score };

  const order = (layout: ArrayLike<number>): DragOrder =>
    orderDrags(save, account, start, layout);

  // Planning again on the answer is the last search made here, so it finds
  // nothing either. That holds for the board as its drags leave it, so the
  // drags are put in order before each search.
  const seats =
    scope === "all"
      ? seatCharacters(save, account, start)
      : { layout: start, staying: [] };
  // As its drags leave it: a character may have to stay after all. The search
  // starts from here, so it takes no character back.
  const seated = order(seats.layout);
  const base = Int16Array.from(seated.layout);
  let layout: Int16Array = base;
  let { drags } = seated;
  const held = new Set([...seats.staying, ...seated.staying]);
  for (let search = 0; search < MOST_SEARCHES; search++) {
    const better = searchFrom(job, layout);
    if (better === null) {
      break;
    }
    const next = order(
      search === 0 ? better : finish(job, base, better).layout
    );
    for (const id of next.staying) {
      held.add(id);
    }
    if (next.layout.every((id, place) => id === layout[place])) {
      break;
    }
    layout = Int16Array.from(next.layout);
    ({ drags } = next);
  }

  const now = layCogs(account, start);
  const before = layCogs(account, base);
  let planned = layCogs(account, layout);
  // Characters that had to stay can leave less than was found.
  if (Math.exp(score(planned) - score(before)) - 1 < LEAST_GAIN) {
    layout = base;
    ({ drags } = seated);
    planned = before;
  }
  return {
    weights,
    measured: null,
    layout: Array.from(layout),
    used: Array.from(layout).filter(
      (id, place) => id !== EMPTY && (place < SPARE_FROM || place >= SIDE_FROM)
    ),
    drags,
    staying: heldBack(job, start, layout, held),
    gain: Math.exp(score(planned) - score(now)) - 1,
    now: now.rates(),
    planned: planned.rates(),
  };
};

/** The characters that stay for want of a free Spare place: those a found
 *  board had elsewhere, and with none free also those that may leave their
 *  maker, as the search cannot try them. */
const heldBack = (
  { save, account, scope }: Job,
  start: Int16Array,
  layout: Int16Array,
  held: ReadonlySet<number>
): number[] => {
  const { free, stay } = cogRules(save, account, layout, scope);
  const room = Array.from(free.keys()).some(
    (place) =>
      place >= SPARE_FROM &&
      place < SIDE_FROM &&
      free[place] === 1 &&
      layout[place] === EMPTY
  );
  const characters = (maker: number): number =>
    [0, 1, 2].filter((i) => layout[BOARD_PLACES + 3 * maker + i] !== EMPTY)
      .length;
  return Array.from(start.keys()).flatMap((place) => {
    const id = start[place]!;
    const may =
      !room &&
      isMaker(place) &&
      free[place] === 1 &&
      characters(makerAt(place)) > stay[makerAt(place)]!;
    return id !== EMPTY && layout[place] === id && (held.has(id) || may)
      ? [id]
      : [];
  });
};

type Job = {
  save: ConstructionSave;
  account: ConstructionCogs;
  scope: "all" | "board";
  steps: number;
  weights: GoalWeights;
  score: (board: CogBoard) => number;
};

type Laid = { layout: Int16Array; value: number };

/** The best layout found, or null when it is not worth laying. */
const searchFrom = (job: Job, start: Int16Array): Int16Array | null => {
  const { save, account, score, scope } = job;
  const rules = cogRules(save, account, start, scope);
  const settled = settleSideColumns(job, rules, start);

  const found: Laid[] = [];
  for (let run = 0; run < RUNS; run++) {
    const table = cogTable(account, rules, settled);
    found.push(
      anneal(table, rules, account, score, seeded(run + 1), job.steps / RUNS)
    );
  }
  // A good board near the present one needs few drags, so the board as it lies
  // is one of those to finish.
  const best = [
    settled,
    ...found
      .sort((a, b) => b.value - a.value)
      .slice(0, FINALISTS)
      .map(({ layout }) => settleSideColumns(job, rules, layout)),
  ]
    .map((layout) => finish(job, start, layout))
    .reduce((a, b) => (b.net > a.net ? b : a));
  const gain = best.value - score(layCogs(account, start));
  return Math.exp(gain) - 1 >= LEAST_GAIN ? best.layout : null;
};

// ── The Cog board ───────────────────────────────────────────────────────────

/** One run: the best layout it came by. */
const anneal = (
  table: CogTable,
  rules: CogRules,
  account: ConstructionCogs,
  score: (board: CogBoard) => number,
  random: () => number,
  steps: number
): Laid => {
  const { board } = table;
  const propose = proposer(table, rules, account, random);
  let value = score(board);
  let best: Laid = { layout: board.layout.slice(), value };
  let heat = HOT;
  for (let step = 0; step < steps; step++) {
    if (step % 256 === 0) {
      heat = HOT * (COLD / HOT) ** (step / steps);
    }
    if (!propose()) {
      table.takeBack();
      continue;
    }
    const next = score(board);
    if (next >= value || random() < Math.exp((next - value) / heat)) {
      value = next;
      table.keep();
      if (value > best.value + 1e-12) {
        best = { layout: board.layout.slice(), value };
      }
    } else {
      table.takeBack();
    }
  }
  return best;
};

/** Makes one random change; false when it is not allowed. */
const proposer = (
  { board, move, join, squares }: CogTable,
  { free, takes }: CogRules,
  { cogs }: ConstructionCogs,
  random: () => number
): (() => boolean) => {
  const at = board.layout;
  const places = (from: number, to: number): number[] =>
    Array.from({ length: to - from }, (_, i) => from + i).filter(
      (place) => free[place] === 1
    );
  const pick = <T>(list: readonly T[]): T | undefined =>
    list[Math.floor(random() * list.length)];

  const onBoard = places(0, BOARD_PLACES);
  const makers = places(BOARD_PLACES, SPARE_FROM);
  const allSpares = places(SPARE_FROM, SIDE_FROM);
  const spares = allSpares.filter(
    (place) => at[place] !== EMPTY && !cogs[at[place]!]!.small
  );
  const movable = cogs.flatMap((cog, id) =>
    cog && free[board.placeOf(id)] === 1 ? [cog] : []
  );
  const characters = movable.flatMap(({ id, kind }) =>
    kind === "player" ? [id] : []
  );
  const pieces = EXCOGIA_OFFSETS.map((offset) =>
    movable.flatMap((cog) => (excogiaOffset(cog) === offset ? [cog.id] : []))
  );
  const hasSquare = pieces.every(({ length }) => length > 0);

  const moveSquare = (): boolean => {
    const whole = squares();
    const joined = new Set(whole.flat());
    const loose = pieces.map((ids) =>
      pick(ids.filter((id) => !joined.has(id)))
    );
    const square =
      loose.every((id) => id !== undefined) &&
      (whole.length === 0 || random() < 0.5)
        ? (loose as number[])
        : pick(whole);
    return square !== undefined && join(square, pick(onBoard)!);
  };

  const moveCharacter = (): boolean => {
    const place = pick(onBoard)!;
    if (makers.length > 0 && random() < 0.2) {
      // Back to a maker, with a spare Cog in its place
      const id = pick(characters)!;
      const from = board.placeOf(id);
      const maker = pick(makers)!;
      return (
        from < BOARD_PLACES &&
        at[maker] === EMPTY &&
        move(from, maker) &&
        (spares.length === 0 || move(from, pick(spares)!))
      );
    }
    const from = board.placeOf(pick(characters)!);
    if (isMaker(from) && at[place] !== EMPTY && !takes(at[place]!, from)) {
      const spare = allSpares.find((s) => at[s] === EMPTY);
      if (spare === undefined || !move(place, spare)) {
        return false;
      }
    }
    return move(place, from);
  };

  return () => {
    if (onBoard.length === 0) {
      return false;
    }
    const roll = random();
    if (roll < 0.01 && hasSquare) {
      return moveSquare();
    }
    if (roll < 0.06 && characters.length > 0) {
      return moveCharacter();
    }
    const place = pick(onBoard)!;
    if (spares.length > 0 && random() < 0.6) {
      const spare = pick(spares)!;
      return at[spare] !== EMPTY && move(place, spare);
    }
    return move(place, pick(onBoard)!);
  };
};

// ── The Side columns ────────────────────────────────────────────────────────

const KINDS = ["flaggyRate", "buildRate", "constructionExp"] as const;

/** Fills the Side columns for the board of a layout, by counting every split of
 *  the three kinds. The best Small cogs of a kind come first, those that lie
 *  there already before others as good. */
const settleSideColumns = (
  { account, weights }: Job,
  rules: CogRules,
  start: Int16Array
): Int16Array => {
  const { cogs } = account;
  const layout = start.slice();
  const free = Array.from(layout.keys()).filter((p) => rules.free[p] === 1);
  const side = free.filter((place) => place >= SIDE_FROM);
  if (side.length === 0) {
    return layout;
  }
  const owned = KINDS.map((rate) =>
    [...side, ...free.filter((p) => p >= SPARE_FROM && p < SIDE_FROM)]
      .map((place) => cogs[layout[place]!])
      .filter((cog) => cog?.small?.rate === rate)
      .map((cog) => ({ id: cog!.id, percent: cog!.small!.percent }))
      .sort((a, b) => b.percent - a.percent)
  );
  const summed = owned.map((kind) => {
    const sums = [0];
    for (const { percent } of kind) {
      sums.push(sums.at(-1)! + percent);
    }
    return sums;
  });

  // Each rate is a straight line in the percent of its kind: what the other
  // Cogs give, and what the characters give times that percent.
  const bare = layout.slice();
  for (const place of side) {
    bare[place] = EMPTY;
  }
  const none = layCogs(account, bare).rates();
  const one = bare.slice();
  for (const [kind, [best]] of owned.entries()) {
    if (best) {
      one[one.indexOf(best.id)] = EMPTY;
      one[SIDE_FROM + kind] = best.id;
    }
  }
  const withOne = layCogs(account, one).rates();
  const rateWith = (kind: number, count: number): number => {
    const rate = KINDS[kind]!;
    const percent = owned[kind]![0]?.percent ?? 1;
    return (
      none[rate] +
      ((withOne[rate] - none[rate]) / percent) * summed[kind]![count]!
    );
  };

  const total = Math.min(
    side.length,
    owned.reduce((sum, { length }) => sum + length, 0)
  );
  let best = { value: Number.NEGATIVE_INFINITY, counts: [0, 0, 0] };
  for (let flaggy = 0; flaggy <= Math.min(total, owned[0]!.length); flaggy++) {
    const left = total - flaggy;
    for (let build = 0; build <= Math.min(left, owned[1]!.length); build++) {
      const exp = left - build;
      if (exp <= owned[2]!.length) {
        const value = scoreRates(weights, {
          flaggyRate: rateWith(0, flaggy),
          buildRate: rateWith(1, build),
          constructionExp: rateWith(2, exp),
        });
        if (value > best.value) {
          best = { value, counts: [flaggy, build, exp] };
        }
      }
    }
  }

  const chosen = new Set(
    owned.flatMap((kind, i) =>
      kind.slice(0, best.counts[i]).map(({ id }) => id)
    )
  );
  const places = side.filter((place) => !chosen.has(layout[place]!));
  // An empty place is filled first: it costs the same and nothing leaves.
  places.sort(
    (a, b) => Number(layout[a] !== EMPTY) - Number(layout[b] !== EMPTY)
  );
  for (const id of chosen) {
    const from = layout.indexOf(id);
    if (from < SIDE_FROM) {
      const to = places.shift()!;
      layout[from] = layout[to]!;
      layout[to] = id;
    }
  }
  return layout;
};

// ── Drags that add too little ───────────────────────────────────────────────

/** `net` is the value less the price of the drags. */
type Finished = Laid & { net: number };

const MOST_POLISHES = 5;

/** The best board near a found one, its drags counted. */
const finish = (job: Job, start: Int16Array, found: Int16Array): Finished => {
  let best = withoutIdleDrags(job, start, found);
  for (let i = 0; i < MOST_POLISHES; i++) {
    const next = withoutIdleDrags(job, start, climb(job, start, best.layout));
    if (next.net <= best.net + 1e-12) {
      break;
    }
    best = next;
  }
  return best;
};

/** Makes every single swap that is worth its drags, until none is left. */
const climb = (
  { save, account, score, scope }: Job,
  start: Int16Array,
  from: Int16Array
): Int16Array => {
  const rules = cogRules(save, account, start, scope);
  const { board, move, keep, takeBack } = cogTable(account, rules, from);
  const at = board.layout;
  let drags = countDrags(start, at);
  let best = score(board) - LEAST_PER_DRAG * drags;
  for (let climbing = true; climbing;) {
    climbing = false;
    for (let place = 0; place < BOARD_PLACES; place++) {
      for (let other = place + 1; other < SIDE_FROM; other++) {
        const id = at[other]!;
        if (
          other >= BOARD_PLACES &&
          (id === EMPTY || account.cogs[id]!.small)
        ) {
          continue;
        }
        if (!move(place, other)) {
          continue;
        }
        const value = score(board);
        // A swap saves two drags at most, so most need no count.
        const count =
          value - LEAST_PER_DRAG * (drags - 2) > best
            ? countDrags(start, at)
            : Number.POSITIVE_INFINITY;
        if (value - LEAST_PER_DRAG * count > best + 1e-9) {
          best = value - LEAST_PER_DRAG * count;
          drags = count;
          keep();
          climbing = true;
        } else {
          takeBack();
        }
      }
    }
  }
  return at.slice();
};

/** How many Cogs one change may bring back at most, a square aside. */
const LONGEST_CHAIN = 4;

/** Takes changes back, the one that adds least per drag first, until each that
 *  is left adds enough. */
const withoutIdleDrags = (
  { save, account, score, scope }: Job,
  start: Int16Array,
  planned: Int16Array
): Finished => {
  const table = cogTable(
    account,
    cogRules(save, account, start, scope),
    planned
  );
  const { board } = table;
  const at = board.layout;
  const home = new Int16Array(start.length).fill(EMPTY);
  for (const [place, id] of start.entries()) {
    if (id !== EMPTY) {
      home[id] = place;
    }
  }

  let value = score(board);
  let drags = countDrags(start, at);
  for (;;) {
    let least = LEAST_PER_DRAG;
    let back: { swaps: number[]; value: number; drags: number } | null = null;
    const consider = (swaps: readonly number[]): void => {
      const fewer = drags - countDrags(start, at);
      if (fewer <= 0 || !table.allows(swaps)) {
        return;
      }
      const left = score(board);
      const perDrag = (value - left) / fewer;
      if (perDrag < least) {
        least = perDrag;
        back = { swaps: [...swaps], value: left, drags: drags - fewer };
      }
    };
    const undo = (swaps: readonly number[]): void => {
      for (let i = swaps.length - 2; i >= 0; i -= 2) {
        board.swap(swaps[i]!, swaps[i + 1]!);
      }
    };

    const squares = table.squares();
    const joined = new Set(squares.flat());
    for (const place of at.keys()) {
      const id = at[place]!;
      if (id !== EMPTY && place !== home[id] && !joined.has(id)) {
        const swaps: number[] = [];
        let next = id;
        while (swaps.length < 2 * LONGEST_CHAIN) {
          const to = home[next]!;
          const from = board.placeOf(next);
          if (at[to] !== EMPTY && joined.has(at[to]!)) {
            break;
          }
          board.swap(to, from);
          swaps.push(to, from);
          consider(swaps);
          // What came off that place, or what belongs on it, goes home next.
          next = at[from] === EMPTY ? start[from]! : at[from]!;
          if (next === EMPTY || home[next] === board.placeOf(next)) {
            break;
          }
          if (joined.has(next)) {
            break;
          }
        }
        undo(swaps);
      }
    }
    for (const square of squares) {
      const swaps = square.flatMap((id) => {
        const from = board.placeOf(id);
        const to = home[id]!;
        const stranger = at[to]!;
        if (
          from === to ||
          (joined.has(stranger) && !square.includes(stranger))
        ) {
          return [];
        }
        board.swap(to, from);
        return [to, from];
      });
      if (square.every((id) => board.placeOf(id) === home[id])) {
        consider(swaps);
      }
      undo(swaps);
    }

    if (back === null) {
      break;
    }
    const taken = back as { swaps: number[]; value: number; drags: number };
    for (let i = 0; i < taken.swaps.length; i += 2) {
      board.swap(taken.swaps[i]!, taken.swaps[i + 1]!);
    }
    table.refresh();
    ({ value, drags } = taken);
  }
  return {
    layout: at.slice(),
    value,
    net: value - LEAST_PER_DRAG * drags,
  };
};
