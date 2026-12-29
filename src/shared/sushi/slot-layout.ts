/**
 * The Slot layout (#218, #238, ADR 0031): owned Slots one contiguous
 * row-major block (`0..N-1`), the Plates in Plate bands down the columns
 * from the left, Hot first, under the Hot columns (the columns that will be
 * green). Once in bands, nothing moves again. Planned as the fewest Slot moves
 * with Movement Mittens; a Slot holding a sushi is first cleared with a Move
 * (MOVE off) onto an empty Slot that stays. Too few empty Slots: the moves
 * that fit are planned, the rest deferred; never a Merge to make room.
 *
 * @see docs/game-data/sushi-station.md
 */
import { type Board, COLUMNS, type Sushi, slotName, withSushi } from "./board";
import {
  type Bottleneck,
  defaultOtherFire,
  FIRE,
  type FirePlan,
  fireRule,
  type OtherFire,
  PLATE,
  type StationModel,
} from "./optimizer";
import { slotMove } from "./rules";

/** A sushi Move (MOVE off) that empties a Slot about to move. */
export type ClearStep = {
  readonly kind: "move";
  readonly from: number;
  readonly to: number;
  readonly prediction: Board;
};

/** One Slot move (MOVE on) and why. */
export type SlotMoveStep = {
  readonly kind: "swap" | "move";
  readonly from: number;
  readonly to: number;
  readonly prediction: Board;
  /** The log line of this rearrangement decision. */
  readonly reason: string;
};

export type SlotLayoutPlan = {
  /** Moves that clear the Slots about to move, before MOVE is turned on. */
  readonly clears: readonly ClearStep[];
  readonly slotMoves: readonly SlotMoveStep[];
  /** One line per Slot move left for later, with its reason. */
  readonly deferred: readonly string[];
  /** The Board after the clears and the Slot moves. */
  readonly board: Board;
};

const columnsText = (columns: readonly number[]): string =>
  columns.map((c) => c + 1).join(", ");

type SlotAt = { kind: "slot"; plate: number; sushi: Sushi };

const slotAt = (board: Board, at: number): SlotAt | null => {
  const p = board.positions[at];
  return p?.kind === "slot" ? p : null;
};

/**
 * Which Slots the plan uses: each must be empty when MOVE goes on, so each
 * occupied one needs an empty Slot of its own that the plan leaves alone.
 */
const createBudget = (board: Board) => {
  const involved = new Set<number>();
  /** Occupied Slots the plan uses, and empty Slots it leaves alone. */
  let occupied = 0;
  let free = board.positions.filter(
    (p) => p.kind === "slot" && p.sushi === null
  ).length;
  const fits = (more: readonly number[]): true | string => {
    let o = occupied;
    let f = free;
    for (const at of new Set(more)) {
      const sushi = slotAt(board, at)?.sushi;
      if (sushi === "unreadable") {
        return "it holds an Unreadable sushi";
      }
      if (involved.has(at) || sushi === undefined) {
        continue;
      }
      if (sushi === null) {
        f--;
      } else {
        o++;
      }
    }
    return o <= f || "its sushi has no empty Slot to go to";
  };
  return {
    involved,
    fits,
    take: (more: readonly number[]) => {
      for (const at of new Set(more)) {
        const sushi = slotAt(board, at)?.sushi;
        if (!involved.has(at) && sushi !== undefined) {
          if (sushi === null) {
            free--;
          } else {
            occupied++;
          }
        }
        involved.add(at);
      }
    },
  };
};

/** The order the bands take the Plate types in (ADR 0031). */
const BAND_PLATES: readonly number[] = [
  PLATE.hot,
  PLATE.cold,
  PLATE.milktoast,
  PLATE.regular,
];

const PLATE_NAMES: Readonly<Record<number, string>> = {
  [PLATE.regular]: "regular",
  [PLATE.hot]: "Hot",
  [PLATE.cold]: "Cold",
  [PLATE.milktoast]: "Milktoast",
};

/** The columns with a Fire (lit). */
export const litColumns = (board: Board): number[] =>
  board.fires.map((f, c) => (f === FIRE.none ? -1 : c)).filter((c) => c >= 0);

/** A Plate type's name in log lines. */
export const plateName = (plate: number): string =>
  PLATE_NAMES[plate] ?? `type ${plate}`;

/**
 * The Plate bands (ADR 0031): the Plate type each position of the block
 * `0..N-1` should hold. The block is taken column by column, the Hot columns
 * first, then the other lit columns, then the unlit ones, each ascending and
 * each top to bottom; it gets the owned Plates Hot first, then Cold,
 * Milktoast and regular (any other code last). `lit` defaults to the
 * columns with a Fire on `board`.
 */
export const plateBands = (
  board: Board,
  hotColumns: readonly number[],
  lit: readonly number[] = litColumns(board)
): Map<number, number> => {
  const counts = new Map<number, number>();
  let n = 0;
  for (const p of board.positions) {
    if (p.kind === "slot") {
      counts.set(p.plate, (counts.get(p.plate) ?? 0) + 1);
      n++;
    }
  }
  const types = [
    ...BAND_PLATES,
    ...[...counts.keys()]
      .filter((t) => !BAND_PLATES.includes(t))
      .sort((a, b) => a - b),
  ];
  const sequence = types.flatMap((t) =>
    Array.from({ length: counts.get(t) ?? 0 }, () => t)
  );
  const hot = [...new Set(hotColumns)].sort((a, b) => a - b);
  const rest = Array.from({ length: COLUMNS }, (_, c) => c).filter(
    (c) => !hot.includes(c)
  );
  const isLit = (c: number) => lit.includes(c);
  const columns = [
    ...hot,
    ...rest.filter(isLit),
    ...rest.filter((c) => !isLit(c)),
  ];
  const bands = new Map<number, number>();
  let i = 0;
  for (const c of columns) {
    for (let at = c; at < n; at += COLUMNS) {
      bands.set(at, sequence[i++]!);
    }
  }
  return bands;
};

/** A cost that sorts an Unreadable Slot after any other. */
const UNMOVABLE = 1000;

/** Whether score `a` sorts before `b`, element by element. */
const before = (a: readonly number[], b: readonly number[]): boolean => {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return a[i]! < b[i]!;
    }
  }
  return false;
};

/**
 * The fewest Slot moves to the Plate bands (ADR 0031): owned Slots one
 * row-major block, then each Plate of the block on its band's type. Plates
 * already right never move. When empty Slots run short: contiguity first,
 * then Hot Plates into the Hot columns, then the rest of the bands; a move
 * that does not fit is deferred and its Slots left alone. `hotColumns`
 * empty means no column is better than another for a Hot Plate; `lit` is
 * the lit set the bands go by (`plateBands`).
 */
export const planSlotLayout = (
  board: Board,
  hotColumns: readonly number[],
  lit: readonly number[] = litColumns(board)
): SlotLayoutPlan => {
  const owned: number[] = [];
  board.positions.forEach((p, at) => {
    if (p.kind === "slot") {
      owned.push(at);
    }
  });
  const n = owned.length;
  const hot = new Set(hotColumns);
  const inHot = (at: number): boolean => hot.has(at % COLUMNS);
  const bands = plateBands(board, hotColumns, lit);
  const band = (at: number): number => bands.get(at)!;
  const bandText = (at: number): string => `the ${plateName(band(at))} band`;

  const budget = createBudget(board);
  const deferred: string[] = [];
  /** Planned Slot moves by the positions they start from (original Board). */
  const moves: {
    kind: "move" | "swap";
    from: number;
    to: number;
    reason: string;
  }[] = [];

  // Contiguity: every Slot past the block goes into a gap in it, a gap of
  // its own band if one is left. Hot Slots choose first.
  const outside = owned.filter((at) => at >= n);
  const gaps = board.positions
    .map((p, at) => (p.kind === "locked" && at < n ? at : -1))
    .filter((at) => at >= 0);
  const plateOf = (at: number): number => slotAt(board, at)!.plate;
  const ordered = [
    ...outside.filter((at) => plateOf(at) === PLATE.hot),
    ...outside.filter((at) => plateOf(at) !== PLATE.hot),
  ];
  /** The Plate each block position holds as the plan goes. */
  const plates = new Map<number, number>();
  for (const at of owned) {
    if (at < n) {
      plates.set(at, plateOf(at));
    }
  }
  const takeGap = (from: number): number => {
    const own = gaps.findIndex((g) => band(g) === plateOf(from));
    return gaps.splice(own >= 0 ? own : 0, 1)[0]!;
  };
  /** Slots that cannot move now, with why; they name a gap once the rest took theirs. */
  const stuck: { from: number; why: string }[] = [];
  for (const from of ordered) {
    const fits = budget.fits([from]);
    if (fits !== true) {
      stuck.push({ from, why: fits });
      continue;
    }
    const to = takeGap(from);
    budget.take([from]);
    moves.push({
      kind: "move",
      from,
      to,
      reason: `Slot ${slotName(from)} -> ${slotName(to)}: owned Slots must be one row-major block, ${slotName(to)} is a gap in the first ${n} (${bandText(to)})`,
    });
    plates.set(to, plateOf(from));
  }
  for (const { from, why } of stuck) {
    deferred.push(
      `Slot ${slotName(from)} -> ${slotName(takeGap(from))} deferred: ${why}`
    );
  }

  // The bands: swap two wrong Plates, the one at `from` going right at `to`.
  // Swaps that put both right first, then one that leaves such a pair,
  // then the cheapest to clear. Hot Plates into the Hot columns go first,
  // then every band; only swaps the empty Slots allow are made.
  const left = new Set(
    [...plates.keys()].filter((at) => plates.get(at) !== band(at))
  );
  const plateIn = (at: number): number => plates.get(at)!;
  const cost = (at: number): number => {
    const sushi = slotAt(board, at)?.sushi;
    if (sushi === "unreadable") {
      return UNMOVABLE;
    }
    return typeof sushi === "number" && !budget.involved.has(at) ? 1 : 0;
  };
  const best = (
    hotOnly: boolean,
    fitting: boolean
  ): { from: number; to: number } | null => {
    // Wrong Plates by what they hold and what their band wants.
    const wrong = new Map<string, number>();
    for (const r of left) {
      const key = `${plateIn(r)}>${band(r)}`;
      wrong.set(key, (wrong.get(key) ?? 0) + 1);
    }
    let found: { from: number; to: number; score: number[] } | null = null;
    for (const to of left) {
      if (hotOnly && !(band(to) === PLATE.hot && inHot(to))) {
        continue;
      }
      for (const from of left) {
        if (from === to || plateIn(from) !== band(to)) {
          continue;
        }
        if (fitting && budget.fits([from, to]) !== true) {
          continue;
        }
        const both = plateIn(to) === band(from);
        // After a one-sided swap `from` holds `to`'s Plate: a Plate that
        // wants to go there in return makes the next swap put both right.
        const next = (wrong.get(`${band(from)}>${plateIn(to)}`) ?? 0) > 0;
        const score = [
          both ? 0 : next ? 1 : 2,
          cost(from) + cost(to),
          Math.min(from, to),
          Math.max(from, to),
        ];
        if (found === null || before(score, found.score)) {
          found = { from, to, score };
        }
      }
    }
    return found;
  };
  /** Swaps `from` and `to` in the plan's Plates; whether `from` lands right too. */
  const swapPlates = (from: number, to: number): boolean => {
    const moved = plateIn(from);
    const back = plateIn(to);
    plates.set(to, moved);
    plates.set(from, back);
    left.delete(to);
    if (back === band(from)) {
      left.delete(from);
    }
    return back === band(from);
  };
  const hotText = columnsText([...hot].sort((a, b) => a - b));
  for (const hotOnly of [true, false]) {
    for (
      let swap = best(hotOnly, true);
      swap !== null;
      swap = best(hotOnly, true)
    ) {
      const { from, to } = swap;
      const moved = plateIn(from);
      const back = plateIn(to);
      budget.take([from, to]);
      const both = swapPlates(from, to);
      const under =
        moved === PLATE.hot && inHot(to)
          ? `, under the Hot columns (${hotText})`
          : "";
      const also = both
        ? `; its ${plateName(back)} Plate goes to ${slotName(from)}, in ${bandText(from)}`
        : "";
      moves.push({
        kind: "swap",
        from,
        to,
        reason: `${plateName(moved)} Plate ${slotName(from)} -> ${slotName(to)}: ${slotName(to)} is in ${bandText(to)}${under}${also}`,
      });
    }
  }
  // What the empty Slots do not allow yet: the swaps still to make, each
  // deferred with why. None of them is planned, so none undoes a move made.
  for (const hotOnly of [true, false]) {
    for (
      let swap = best(hotOnly, false);
      swap !== null;
      swap = best(hotOnly, false)
    ) {
      const { from, to } = swap;
      const fits = budget.fits([from, to]);
      deferred.push(
        `${plateName(plateIn(from))} Plate ${slotName(from)} -> ${slotName(to)} deferred: ${
          fits === true ? "it waits on a Slot move deferred before it" : fits
        }`
      );
      swapPlates(from, to);
    }
  }

  // Clears: each occupied Slot that moves sends its sushi to the first empty
  // Slot the plan leaves alone.
  const clears: ClearStep[] = [];
  let b = board;
  const destinations = board.positions
    .map((p, at) =>
      p.kind === "slot" && p.sushi === null && !budget.involved.has(at)
        ? at
        : -1
    )
    .filter((at) => at >= 0);
  for (const from of [...budget.involved].sort((x, y) => x - y)) {
    const sushi = slotAt(board, from)?.sushi;
    if (typeof sushi !== "number") {
      continue;
    }
    const to = destinations.shift()!;
    b = withSushi(
      b,
      new Map<number, Sushi>([
        [from, null],
        [to, sushi],
      ])
    );
    clears.push({ kind: "move", from, to, prediction: b });
  }

  const slotMoves: SlotMoveStep[] = [];
  for (const m of moves) {
    const outcome = slotMove(b, m.from, m.to);
    if (outcome.kind === "refused") {
      throw new Error(
        `slot layout: planned an illegal Slot move (${outcome.reason})`
      );
    }
    b = outcome.board;
    slotMoves.push({ ...m, kind: outcome.kind, prediction: b });
  }
  return { clears, slotMoves, deferred, board: b };
};

/**
 * The columns whose Fire has the highest multiplier (green), when some
 * column holding a Slot has a lower one; else none (every Fire alike).
 */
export const hotColumnsOf = (
  board: Board,
  fires: readonly number[]
): number[] => {
  const withSlots = new Set<number>();
  board.positions.forEach((p, at) => {
    if (p.kind === "slot") {
      withSlots.add(at % COLUMNS);
    }
  });
  const green = [...withSlots]
    .filter((c) => fires[c] === FIRE.barium)
    .sort((a, b) => a - b);
  return green.length === 0 || green.length === withSlots.size ? [] : green;
};

export type LayoutFires = {
  /** The Fire rule on the Board as the Slot moves leave it. */
  readonly fires: FirePlan;
  readonly hotColumns: readonly number[];
  readonly layout: SlotLayoutPlan;
};

/**
 * "Let the script set Fires" with Movement Mittens (#218): the Hot columns are the
 * leftmost `k` lit columns, `k` the fewest for which the Fire rule, on the
 * Board those Slot moves make, needs no more than `k` green columns. The
 * Hot columns are then the leftmost lit columns, as many as are green, so
 * the Plate bands are the same for every `k` (ADR 0031).
 *
 * `lit` (default: the columns with a Fire on `board`) is the lit set the
 * bands go by; park passes the Save's, so a Fire hidden on screen does not
 * reorder them (its column may then be Hot without turning green until it
 * shows again).
 */
export const layoutFires = (
  board: Board,
  model: StationModel,
  b: Bottleneck,
  otherFire: OtherFire = defaultOtherFire,
  lit: readonly number[] = litColumns(board)
): LayoutFires => {
  const order = [...lit].sort((x, y) => x - y);
  let hotColumns: readonly number[] = [];
  let layout = planSlotLayout(board, hotColumns, lit);
  let fires = fireRule(layout.board, model, b, otherFire);
  for (let k = 1; k <= order.length; k++) {
    // The Fires are picked on the Board this very plan makes.
    hotColumns = order.slice(0, k);
    layout = planSlotLayout(board, hotColumns, lit);
    fires = fireRule(layout.board, model, b, otherFire);
    if (fires.green.columns.length <= k) {
      break;
    }
  }
  return { fires, hotColumns, layout };
};
