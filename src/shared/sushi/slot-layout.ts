/**
 * The Slot layout (#218, #238): owned Slots one contiguous row-major block
 * (`0..N-1`), and as many Hot Plates as fit in the Hot columns (the columns
 * that will be green). Nothing else moves. Planned as the fewest Slot moves
 * with Movement Mittens; a Slot holding a sushi is first cleared with a Move
 * (MOVE off) onto an empty Slot that stays. Too few empty Slots: the moves
 * that fit are planned, the rest deferred; never a Merge to make room.
 *
 * @see docs/game-data/sushi-station.md
 */
import { type Board, COLUMNS, type Sushi, withSushi } from "./board";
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

const cell = (at: number): string =>
  `r${Math.floor(at / COLUMNS)}c${at % COLUMNS}`;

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
  const fits = (more: readonly number[]): true | string => {
    for (const at of more) {
      if (slotAt(board, at)?.sushi === "unreadable") {
        return "it holds an Unreadable sushi";
      }
    }
    const all = new Set([...involved, ...more]);
    let occupied = 0;
    let free = 0;
    board.positions.forEach((p, at) => {
      if (p.kind !== "slot") {
        return;
      }
      if (all.has(at)) {
        occupied += typeof p.sushi === "number" ? 1 : 0;
      } else if (p.sushi === null) {
        free++;
      }
    });
    return occupied <= free || "its sushi has no empty Slot to go to";
  };
  return {
    involved,
    fits,
    take: (more: readonly number[]) => {
      for (const at of more) {
        involved.add(at);
      }
    },
  };
};

/**
 * The fewest Slot moves to the target layout. `hotColumns` empty means no
 * column is better than another: only contiguity counts.
 */
export const planSlotLayout = (
  board: Board,
  hotColumns: readonly number[]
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
  const isHot = (at: number): boolean => slotAt(board, at)?.plate === PLATE.hot;

  const budget = createBudget(board);
  const deferred: string[] = [];
  /** Planned Slot moves by the positions they start from (original Board). */
  const moves: {
    kind: "move" | "swap";
    from: number;
    to: number;
    reason: string;
  }[] = [];

  // Contiguity: every Slot past the block goes into a gap in it. A Hot Slot
  // takes a gap in a Hot column first, any other Slot a gap outside them.
  const outside = owned.filter((at) => at >= n);
  const gaps = board.positions
    .map((p, at) => (p.kind === "locked" && at < n ? at : -1))
    .filter((at) => at >= 0);
  const takeGap = (wantHot: boolean): number => {
    const i = gaps.findIndex((g) => inHot(g) === wantHot);
    const at = gaps.splice(i >= 0 ? i : 0, 1)[0]!;
    return at;
  };
  const ordered = [
    ...outside.filter((at) => isHot(at) && hot.size > 0),
    ...outside.filter((at) => !(isHot(at) && hot.size > 0)),
  ];
  /** Plates in the Hot columns after the contiguity moves. */
  const placed = new Map<number, number>();
  for (const from of ordered) {
    const to = takeGap(isHot(from) && hot.size > 0);
    const reason = `Slot ${cell(from)} -> ${cell(to)}: owned Slots must be one row-major block, ${cell(to)} is a gap in the first ${n}`;
    const fits = budget.fits([from]);
    if (fits !== true) {
      deferred.push(`Slot ${cell(from)} -> ${cell(to)} deferred: ${fits}`);
      continue;
    }
    budget.take([from]);
    moves.push({ kind: "move", from, to, reason });
    placed.set(to, slotAt(board, from)!.plate);
  }

  // Hot Plates: swap a Hot Plate outside the Hot columns with another Plate
  // inside them until as many as fit are in. Empty pairs first.
  if (hot.size > 0) {
    const where = new Map<number, number>();
    for (const at of owned) {
      if (!moves.some((m) => m.from === at)) {
        where.set(at, slotAt(board, at)!.plate);
      }
    }
    for (const [at, plate] of placed) {
      where.set(at, plate);
    }
    const hotTotal = [...where.values()].filter((p) => p === PLATE.hot).length;
    const capacity = [...where.keys()].filter(inHot).length;
    const want = Math.min(hotTotal, capacity);
    let have = [...where].filter(
      ([at, plate]) => inHot(at) && plate === PLATE.hot
    ).length;
    const free = (at: number) =>
      !budget.involved.has(at) &&
      !placed.has(at) &&
      board.positions[at]?.kind === "slot";
    const cost = (at: number) =>
      typeof slotAt(board, at)?.sushi === "number" ? 1 : 0;
    const byCost = (list: number[]) =>
      list.sort((a, b) => cost(a) - cost(b) || a - b);
    const sources = byCost(
      [...where.keys()].filter(
        (at) => !inHot(at) && where.get(at) === PLATE.hot && free(at)
      )
    );
    const targets = byCost(
      [...where.keys()].filter(
        (at) => inHot(at) && where.get(at) !== PLATE.hot && free(at)
      )
    );
    const target = want;
    while (have < want) {
      const from = sources.shift();
      const to = targets.shift();
      if (from === undefined || to === undefined) {
        break;
      }
      const reason = `Hot Plate ${cell(from)} -> ${cell(to)}: the Hot columns (${columnsText(hotColumns)}) need ${target} Hot Plate${target === 1 ? "" : "s"}, have ${have}`;
      const fits = budget.fits([from, to]);
      if (fits !== true) {
        deferred.push(
          `Hot Plate ${cell(from)} -> ${cell(to)} deferred: ${fits}`
        );
        continue;
      }
      budget.take([from, to]);
      moves.push({ kind: "swap", from, to, reason });
      have++;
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
 * "Let Auto set Fires" with Movement Mittens (#218): the Hot columns are the
 * leftmost `k` lit columns, `k` the fewest for which the Fire rule, on the
 * Board those Slot moves make, needs no more than `k` green columns. Then
 * the Hot Plates go where the Fires will be green.
 */
export const layoutFires = (
  board: Board,
  model: StationModel,
  b: Bottleneck,
  otherFire: OtherFire = defaultOtherFire
): LayoutFires => {
  const lit = board.fires
    .map((f, c) => (f === FIRE.none ? -1 : c))
    .filter((c) => c >= 0);
  let fires = fireRule(board, model, b, otherFire);
  for (let k = 1; k <= lit.length; k++) {
    const trial = planSlotLayout(board, lit.slice(0, k));
    fires = fireRule(trial.board, model, b, otherFire);
    if (fires.green.columns.length <= k) {
      break;
    }
  }
  const hotColumns = hotColumnsOf(board, fires.fires);
  return { fires, hotColumns, layout: planSlotLayout(board, hotColumns) };
};
