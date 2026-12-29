import { describe, expect, test } from "bun:test";
import {
  type Board,
  COLUMNS,
  formatBoard,
  parseBoard,
  type Position,
  POSITIONS,
} from "./board";
import {
  FIRE,
  PLATE,
  parkedLayout,
  type StationModel,
  slotMultiplier,
} from "./optimizer";
import { slotMove } from "./rules";
import {
  hotColumnsOf,
  layoutFires,
  litColumns,
  planSlotLayout,
  plateBands,
} from "./slot-layout";

/** Replays a plan on the simulator: every clear a Move onto an empty Slot, every Slot move legal. */
const replay = (board: Board, plan: ReturnType<typeof planSlotLayout>) => {
  let b = board;
  for (const c of plan.clears) {
    const from = b.positions[c.from]!;
    const to = b.positions[c.to]!;
    expect(from.kind === "slot" && typeof from.sushi === "number").toBe(true);
    expect(to.kind === "slot" && to.sushi === null).toBe(true);
    expect(formatBoard(c.prediction)).not.toEqual(formatBoard(b));
    b = c.prediction;
  }
  for (const m of plan.slotMoves) {
    const outcome = slotMove(b, m.from, m.to);
    expect(outcome.kind).toBe(m.kind);
    if (outcome.kind === "refused") {
      throw new Error(outcome.reason);
    }
    expect(formatBoard(outcome.board)).toEqual(formatBoard(m.prediction));
    b = outcome.board;
  }
  expect(formatBoard(plan.board)).toEqual(formatBoard(b));
  return b;
};

const row = (...tokens: string[]) => tokens.join(" ");
const full = (token: string) =>
  row(...Array.from({ length: COLUMNS }, () => token));

/** Plans nothing at all. */
const still = (plan: ReturnType<typeof planSlotLayout>) => {
  expect(plan.clears).toEqual([]);
  expect(plan.slotMoves).toEqual([]);
  expect(plan.deferred).toEqual([]);
};

describe("Board notation", () => {
  test("Cold and Milktoast Plates read and write as c and m", () => {
    const lines = [full("#").replace(/^(# ){5}/, "5c .m 3h . ?c ")];
    const board = parseBoard(lines);
    expect(
      board.positions.slice(0, 5).map((p) => p.kind === "slot" && p.plate)
    ).toEqual([
      PLATE.cold,
      PLATE.milktoast,
      PLATE.hot,
      PLATE.regular,
      PLATE.cold,
    ]);
    expect(formatBoard(board)).toEqual(lines);
  });
});

describe("contiguous Slots", () => {
  test("a layout already contiguous and in bands, no Hot column: nothing moves", () => {
    const board = parseBoard([
      row("5h", ...Array.from({ length: COLUMNS - 1 }, () => "5")),
      row(". . 3"),
    ]);
    still(planSlotLayout(board, []));
  });

  test("an empty Slot past the block moves into the gap, one Slot move", () => {
    // 4 owned: positions 0, 1, 3 and r1c0; the block is 0..3, so r1c0 goes to r0c2.
    const board = parseBoard([row("5", ".", "#", "4"), row(".")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves.map((m) => [m.kind, m.from, m.to])).toEqual([
      ["move", 15, 2],
    ]);
    expect(formatBoard(replay(board, plan))).toEqual(
      formatBoard(parseBoard(["5 . . 4"]))
    );
    expect(plan.slotMoves[0]!.reason).toBe(
      "Slot r1c0 -> r0c2: owned Slots must be one row-major block, r0c2 is a gap in the first 4 (the regular band)"
    );
  });

  test("a sushi on the Slot to move is first Moved onto an empty Slot that stays", () => {
    const board = parseBoard([row("5", ".", "#", "."), row("7")]);
    const plan = planSlotLayout(board, []);
    expect(plan.clears.map((c) => [c.from, c.to])).toEqual([[15, 1]]);
    expect(plan.slotMoves.map((m) => [m.from, m.to])).toEqual([[15, 2]]);
    expect(formatBoard(replay(board, plan))).toEqual(
      formatBoard(parseBoard(["5 7 . ."]))
    );
  });

  test("too few empty Slots: what fits is made, the rest deferred with the reason, never a Merge", () => {
    // Two Slots past the block, both holding sushi, one empty Slot to clear onto.
    const board = parseBoard([row("5", "5", ".", "#", "#"), row("7", "8")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves).toHaveLength(1);
    expect(plan.deferred).toEqual([
      "Slot r1c1 -> r0c4 deferred: its sushi has no empty Slot to go to",
    ]);
    replay(board, plan);
  });

  test("an Unreadable sushi on a Slot to move: deferred, never dragged", () => {
    const board = parseBoard([row("5", ".", "#"), row("?")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves).toEqual([]);
    expect(plan.clears).toEqual([]);
    expect(plan.deferred).toEqual([
      "Slot r1c0 -> r0c2 deferred: it holds an Unreadable sushi",
    ]);
  });

  test("a Slot past the block takes a gap of its own band", () => {
    // 5 owned; the gaps r0c1 (Cold band) and r0c3 (regular band).
    const board = parseBoard([row("5c", "#", ".c", "#", "."), row(".", ".c")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves.map((m) => [m.from, m.to])).toEqual([
      [15, 3],
      [16, 1],
    ]);
    expect(plan.slotMoves[1]!.reason).toBe(
      "Slot r1c1 -> r0c1: owned Slots must be one row-major block, r0c1 is a gap in the first 5 (the Cold band)"
    );
    expect(formatBoard(replay(board, plan))).toEqual(
      formatBoard(parseBoard([row("5c", ".c", ".c", ".", ".")]))
    );
  });
});

/** A full first row: the given tokens, then empty regular Slots. */
const first = (...tokens: string[]) =>
  row(...tokens, ...Array.from({ length: COLUMNS - tokens.length }, () => "."));

describe("Hot Plates in the Hot columns", () => {
  test("a Hot Plate outside column 1 swaps with a regular one inside it, the fewest moves", () => {
    const board = parseBoard([first(".", ".", ".h"), row("4h")]);
    const plan = planSlotLayout(board, [0]);
    // Column 1 holds r0c0 and r1c0 (Hot already); r0c2's Hot Plate swaps with r0c0.
    expect(plan.slotMoves.map((m) => [m.kind, m.from, m.to])).toEqual([
      ["swap", 2, 0],
    ]);
    expect(plan.slotMoves[0]!.reason).toBe(
      "Hot Plate r0c2 -> r0c0: r0c0 is in the Hot band, under the Hot columns (1); its regular Plate goes to r0c2, in the regular band"
    );
    expect(formatBoard(replay(board, plan))).toEqual([
      first(".h", ".", "."),
      row("4h", ...Array.from({ length: COLUMNS - 1 }, () => "#")),
    ]);
  });

  test("more Hot Plates than fit: the Hot band runs on into the next column, one swap", () => {
    const board = parseBoard([row(".", ".h", ".h", ".h")]);
    const plan = planSlotLayout(board, [0]);
    expect(plan.slotMoves.map((m) => [m.from, m.to])).toEqual([[3, 0]]);
    replay(board, plan);
  });

  test("a Hot Slot past the block moves into a gap in a Hot column instead of a swap", () => {
    const board = parseBoard([row("#", ".", "."), row(".h")]);
    const plan = planSlotLayout(board, [0]);
    expect(plan.slotMoves.map((m) => [m.kind, m.from, m.to])).toEqual([
      ["move", 15, 0],
    ]);
    replay(board, plan);
  });

  test("Hot swaps use empty Slots before occupied ones", () => {
    const board = parseBoard([first("3", ".", "5h", ".h"), row(".", ".")]);
    const plan = planSlotLayout(board, [0]);
    // The empty pair (r0c3 Hot, r1c0 regular) first; then 5h and the 3 are cleared and swapped.
    expect(plan.slotMoves.map((m) => [m.from, m.to])).toEqual([
      [3, 15],
      [2, 0],
    ]);
    expect(plan.clears.map((c) => c.from).sort()).toEqual([0, 2]);
    replay(board, plan);
  });

  test("no Hot column (every Fire alike): the bands still put the Hot Plates first", () => {
    const board = parseBoard([row(".", ".", ".h")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves.map((m) => [m.from, m.to])).toEqual([[2, 0]]);
    expect(plan.slotMoves[0]!.reason).toBe(
      "Hot Plate r0c2 -> r0c0: r0c0 is in the Hot band; its regular Plate goes to r0c2, in the regular band"
    );
  });
});

describe("Plate bands", () => {
  test("down the columns from the left, Hot, Cold, Milktoast, regular", () => {
    // 20 owned Slots: a full row and r1c0..r1c4. 3 Hot, 2 Cold, 2 Milktoast.
    const board = parseBoard([
      first(".m", ".c", "4h", ".", "5c", "6m", ".h", ".h"),
      row(".", ".", ".", ".", "."),
    ]);
    const bands = plateBands(board, []);
    const at = (r: number, c: number) => bands.get(r * COLUMNS + c);
    expect([at(0, 0), at(1, 0), at(0, 1), at(1, 1), at(0, 2)]).toEqual([
      PLATE.hot,
      PLATE.hot,
      PLATE.hot,
      PLATE.cold,
      PLATE.cold,
    ]);
    expect([at(1, 2), at(0, 3), at(1, 3)]).toEqual([
      PLATE.milktoast,
      PLATE.milktoast,
      PLATE.regular,
    ]);
    const plan = planSlotLayout(board, []);
    // The sushi are cleared off the Slots that move; the Plates end in bands.
    expect(
      formatBoard(replay(board, plan)).map((line) => line.replace(/\d+/g, ""))
    ).toEqual([
      first(".h", ".h", ".c", ".m", ".", ".", ".", ".", "", "", ""),
      row(".h", ".c", ".m", ".", ".", ...Array.from({ length: 10 }, () => "#")),
    ]);
    still(planSlotLayout(plan.board, []));
  });

  test("the Hot columns go first, then the other lit columns, then the unlit ones", () => {
    const fires = Array.from({ length: COLUMNS }, (_, c) =>
      c === 1 ? FIRE.none : c === 3 ? FIRE.barium : FIRE.charcoal
    );
    const board = parseBoard([first(".h", ".h", ".c")], fires);
    const bands = plateBands(board, [3]);
    expect([3, 0, 2, 4, 1].map((at) => bands.get(at))).toEqual([
      PLATE.hot,
      PLATE.hot,
      PLATE.cold,
      PLATE.regular,
      PLATE.regular,
    ]);
  });

  test("a Cold swap says which band it fills", () => {
    const board = parseBoard([row(".", ".c", ".", ".c")]);
    const plan = planSlotLayout(board, []);
    expect(plan.slotMoves.map((m) => m.reason)).toEqual([
      "Cold Plate r0c3 -> r0c0: r0c0 is in the Cold band; its regular Plate goes to r0c3, in the regular band",
    ]);
  });

  test("an Unreadable sushi on a wrong Plate: deferred, never dragged, never a Merge", () => {
    const board = parseBoard([row("?", ".h", ".", ".")]);
    const plan = planSlotLayout(board, [0]);
    expect(plan.slotMoves).toEqual([]);
    expect(plan.clears).toEqual([]);
    expect(plan.deferred).toEqual([
      "Hot Plate r0c1 -> r0c0 deferred: it holds an Unreadable sushi",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Acceptance on many Boards (#311)
// ---------------------------------------------------------------------------

/** A seeded PRNG (mulberry32), so failures repeat. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Scatter = {
  readonly slots: number;
  /** Slots placed anywhere on the Board rather than as a block. */
  readonly scattered: boolean;
  /** The share of Slots holding a sushi. */
  readonly full: number;
  readonly lit: number;
};

/** A Board with Plates of every type in random places. */
const scatteredBoard = (seed: number, s: Scatter): Board => {
  const rand = random(seed);
  const positions: Position[] = Array.from({ length: POSITIONS }, () => ({
    kind: "locked",
  }));
  const where = s.scattered
    ? Array.from({ length: Math.min(POSITIONS, s.slots + 30) }, (_, i) => i)
        .sort(() => rand() - 0.5)
        .slice(0, s.slots)
    : Array.from({ length: s.slots }, (_, i) => i);
  for (const at of where) {
    const r = rand();
    const plate =
      r < 0.25
        ? PLATE.hot
        : r < 0.35
          ? PLATE.cold
          : r < 0.45
            ? PLATE.milktoast
            : PLATE.regular;
    positions[at] = {
      kind: "slot",
      plate,
      sushi: rand() < s.full ? 1 + Math.floor(rand() * 40) : null,
    };
  }
  const fires = Array.from({ length: COLUMNS }, (_, c) =>
    c < s.lit ? FIRE.charcoal : FIRE.none
  );
  return { positions, fires };
};

/** Whether every Slot of the block holds its band's Plate. */
const banded = (board: Board, hotColumns: readonly number[]): boolean => {
  const bands = plateBands(board, hotColumns);
  return [...bands].every(([at, plate]) => {
    const p = board.positions[at]!;
    return p.kind === "slot" && p.plate === plate;
  });
};

/** Plans and replays until nothing is left to plan; the Board at the end. */
const settle = (board: Board, hotColumns: readonly number[]): Board => {
  let b = board;
  for (let round = 0; round < 40; round++) {
    const plan = planSlotLayout(b, hotColumns);
    if (plan.slotMoves.length === 0) {
      return b;
    }
    b = replay(b, plan);
  }
  throw new Error("the Slot layout never settled");
};

const plates = (board: Board): number[] =>
  board.positions.flatMap((p) => (p.kind === "slot" ? [p.plate] : []));

const many: Scatter[] = Array.from({ length: 40 }, (_, i) => ({
  slots: 12 + ((i * 37) % 100),
  scattered: i % 2 === 0,
  full: 0.3 + ((i * 13) % 5) / 10,
  lit: 3 + ((i * 7) % 13),
}));

describe("Plate bands, acceptance", () => {
  test("idempotent: a Board in bands plans nothing", () => {
    many.forEach((s, i) => {
      const board = scatteredBoard(i, s);
      const lit = litColumns(board);
      for (const k of [0, 1, 3]) {
        const hot = lit.slice(0, k);
        const done = settle(board, hot);
        expect(banded(done, hot)).toBe(true);
        still(planSlotLayout(done, hot));
      }
    });
  });

  test("Fire-stable: any Fire type, any number of leftmost-lit Hot columns, plans nothing", () => {
    const types = [
      FIRE.charcoal,
      FIRE.barium,
      FIRE.copper,
      FIRE.lithium,
      FIRE.potassium,
    ];
    many.forEach((s, i) => {
      const board = scatteredBoard(i, s);
      const lit = litColumns(board);
      const done = settle(board, lit.slice(0, 1));
      const rand = random(i + 1000);
      for (let trial = 0; trial < 5; trial++) {
        const fires = done.fires.map((f) =>
          f === FIRE.none ? f : types[Math.floor(rand() * types.length)]!
        );
        const k = Math.floor(rand() * (lit.length + 1));
        still(planSlotLayout({ ...done, fires }, lit.slice(0, k)));
      }
    });
  });

  test("Fire-stable through layoutFires: a fuel and a Slots Bottleneck plan nothing", () => {
    const model: StationModel = {
      maxCookTier: 1,
      fuelCap: 100,
      fuelGenBase: 50,
      slotEffectBase: 1,
      fireEffectBase: 1,
      firesOwned: [FIRE.charcoal, FIRE.barium, FIRE.lithium, FIRE.potassium],
      searedKnowledgeOwned: true,
      sparks: 10,
      knowledgeRate: 0.01,
    };
    const bottlenecks = [
      { kind: "fuel", etaHours: 1 },
      { kind: "slots", urgencyHours: 1 },
    ] as const;
    many.slice(0, 16).forEach((s, i) => {
      const scattered = scatteredBoard(i, s);
      // Banded as layoutFires leaves it, then the Fires it sets.
      let board = scattered;
      for (let round = 0; round < 40; round++) {
        const lf = layoutFires(board, model, bottlenecks[0]);
        board = { ...replay(board, lf.layout), fires: lf.fires.fires };
        if (lf.layout.slotMoves.length === 0) {
          break;
        }
      }
      for (const b of bottlenecks) {
        const lf = layoutFires(board, model, b);
        still(lf.layout);
        // And on the Fires that Bottleneck sets.
        still(
          layoutFires({ ...board, fires: lf.fires.fires }, model, b).layout
        );
      }
    });
  });

  test("same earnings: as many Hot Plates in the Hot columns as fit, the same Parked bucks", () => {
    many.forEach((s, i) => {
      const board = scatteredBoard(i, s);
      const lit = litColumns(board);
      for (const k of [1, 2, 4]) {
        const hot = lit.slice(0, k);
        const done = settle(board, hot);
        const inHot = (at: number) => hot.includes(at % COLUMNS);
        const owned = done.positions.flatMap((p, at) =>
          p.kind === "slot" ? [at] : []
        );
        const hotPlates = plates(done).filter((p) => p === PLATE.hot).length;
        const capacity = owned.filter(inHot).length;
        const hotIn = owned.filter(
          (at) =>
            inHot(at) &&
            done.positions[at]!.kind === "slot" &&
            (done.positions[at] as { plate: number }).plate === PLATE.hot
        ).length;
        expect(hotIn).toBe(Math.min(hotPlates, capacity));

        // #218's layout: the same block, the Hot Plates in the Hot columns
        // first and the rest anywhere. Its Parked bucks are the same.
        const fires = done.fires.map((f, c) =>
          hot.includes(c) ? FIRE.barium : f
        );
        const others = plates(done)
          .filter((p) => p !== PLATE.hot)
          .reverse();
        let hotLeft = hotPlates;
        const ordered = [
          ...owned.filter(inHot),
          ...owned.filter((at) => !inHot(at)),
        ];
        const positions = [...done.positions];
        for (const at of ordered) {
          const p = positions[at] as Extract<Position, { kind: "slot" }>;
          const plate = hotLeft-- > 0 ? PLATE.hot : others.pop()!;
          positions[at] = { ...p, plate };
        }
        const bucks = (b: Board) =>
          parkedLayout(
            { ...b, fires },
            { slotEffectBase: 1, fireEffectBase: 1 }
          ).board.positions.reduce(
            (sum, p, at) =>
              p.kind === "slot" && typeof p.sushi === "number"
                ? sum +
                  1.3 ** p.sushi *
                    slotMultiplier(p.plate, fires[at % COLUMNS]!, {
                      slotEffectBase: 1,
                      fireEffectBase: 1,
                    })
                : sum,
            0
          );
        expect(bucks(done)).toBeCloseTo(bucks({ ...done, positions }), 6);
      }
    });
  });

  test("monotone under scarcity: what fits is planned, every Slot move puts a Plate right, replans reach the bands", () => {
    many.forEach((s, i) => {
      const board = scatteredBoard(i, { ...s, full: 0.95 });
      const hot = litColumns(board).slice(0, 2);
      let b = board;
      for (let round = 0; round < 60; round++) {
        const plan = planSlotLayout(b, hot);
        const bands = plateBands(b, hot);
        // Each swap moves only wrong Plates and puts at least one right.
        let at = replay(b, {
          ...plan,
          slotMoves: [],
          board: plan.clears.at(-1)?.prediction ?? b,
        });
        for (const m of plan.slotMoves) {
          if (m.kind === "swap") {
            const plateAt = (x: number) =>
              (at.positions[x] as { plate: number }).plate;
            expect(plateAt(m.from)).not.toBe(bands.get(m.from));
            expect(plateAt(m.to)).not.toBe(bands.get(m.to));
            expect(plateAt(m.from)).toBe(bands.get(m.to)!);
          }
          at = m.prediction;
        }
        if (plan.slotMoves.length === 0 && plan.deferred.length === 0) {
          break;
        }
        b = replay(b, plan);
        // The sushi the Cook Script would Merge away meanwhile: one more empty Slot.
        const occupied = b.positions.findIndex(
          (p) => p.kind === "slot" && typeof p.sushi === "number"
        );
        if (occupied >= 0) {
          const positions = [...b.positions];
          positions[occupied] = {
            ...(positions[occupied] as Extract<Position, { kind: "slot" }>),
            sushi: null,
          };
          b = { ...b, positions };
        }
      }
      expect(banded(b, hot)).toBe(true);
    });
  });

  test("a purchase is cheap: one new Slot of any type plans at most 4 Slot moves", () => {
    many.forEach((s, i) => {
      if (s.slots >= POSITIONS) {
        return;
      }
      const board = scatteredBoard(i, { ...s, full: 0.2 });
      const hot = litColumns(board).slice(0, 2);
      const done = settle(board, hot);
      const n = plates(done).length;
      for (const plate of [
        PLATE.hot,
        PLATE.cold,
        PLATE.milktoast,
        PLATE.regular,
      ]) {
        const positions = [...done.positions];
        positions[n] = { kind: "slot", plate, sushi: null };
        const bought = { ...done, positions };
        const plan = planSlotLayout(bought, hot);
        expect(plan.deferred).toEqual([]);
        expect(plan.slotMoves.length).toBeLessThanOrEqual(4);
        expect(banded(replay(bought, plan), hot)).toBe(true);
      }
    });
  });
});

const model: StationModel = {
  maxCookTier: 1,
  fuelCap: 100,
  fuelGenBase: 50,
  slotEffectBase: 1,
  fireEffectBase: 1,
  firesOwned: [FIRE.charcoal, FIRE.barium],
};
const fuel = { kind: "fuel", etaHours: 1 } as const;

describe("Hot columns", () => {
  const board = parseBoard([first("40", ".", ".h"), row("40h", "3")]);

  test("by the Fires: the green columns while some column holding a Slot is not green", () => {
    const fires = Array.from({ length: COLUMNS }, (_, c) => (c === 0 ? 1 : 0));
    expect(hotColumnsOf(board, fires)).toEqual([0]);
  });

  test("every Fire green, or none: no Hot column", () => {
    expect(hotColumnsOf(board, Array(COLUMNS).fill(1))).toEqual([]);
    expect(hotColumnsOf(board, Array(COLUMNS).fill(0))).toEqual([]);
  });

  test("with Let the script set Fires: k = 1, the Hot Plates go to column 1 and it is the green one", () => {
    const lit = { ...board, fires: Array(COLUMNS).fill(FIRE.barium) };
    const result = layoutFires(lit, model, fuel);
    expect(result.fires.green.columns).toEqual([0]);
    expect(result.hotColumns).toEqual([0]);
    expect(result.layout.slotMoves.map((m) => [m.from, m.to])).toEqual([
      [2, 0],
    ]);
    expect(result.layout.clears.map((c) => c.from)).toEqual([0]);
  });

  test("the lit set the bands go by can come from the Save: a Fire hidden on screen reorders nothing", () => {
    const save = { ...board, fires: Array(COLUMNS).fill(FIRE.charcoal) };
    const done = settle(save, [0]);
    const hidden = {
      ...done,
      fires: done.fires.map((_, c) => (c === 1 ? FIRE.none : FIRE.barium)),
    };
    still(layoutFires(hidden, model, fuel, undefined, litColumns(save)).layout);
  });
});
