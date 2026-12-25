/** How fast this machine is right now, for a timed test whose bound moves with
 *  it (ADR 0080): a fixed amount of work of a board planner's kind, timed.
 *  It imports nothing from any planner or from what a planner uses, so a
 *  slower planner cannot slow its own yardstick. */

const COLUMNS = 12;
const ROWS = 8;
const BOARD = COLUMNS * ROWS;
/** On the board and beside it. */
const PLACES = BOARD + 32;
/** Beyond the edge of the board: nothing ever lies there. */
const OUTSIDE = PLACES;
/** The item that is none: it is worth nothing. */
const NONE = PLACES;
const RATES = 3;
const NEAR = 4;
const HOT = 0.01;
const COLD = 3e-6;

/** Changing it changes every multiple measured with it (ADR 0080). */
const STEPS = 6_000_000;
const WARM_UP_STEPS = STEPS / 10;

/** The time the reference work takes now, on this thread. Call it right before
 *  the work it is the yardstick of. */
export const calibrationMs = (): number => {
  referenceWork(WARM_UP_STEPS);
  const start = performance.now();
  referenceWork(STEPS);
  return performance.now() - start;
};

/** Seeded random swaps on a made-up board, each scored and accepted or taken
 *  back. The score it ends with, and the one it started from. Throws when the
 *  score is not that of the board it ends with. */
export const referenceWork = (
  steps: number
): { start: number; end: number } => {
  const random = xorshift(664);
  // Whole numbers, so that adding and taking away leaves no rounding behind.
  const own = new Float64Array((PLACES + 1) * RATES);
  const gives = new Float64Array((PLACES + 1) * RATES);
  for (let i = 0; i < PLACES * RATES; i++) {
    own[i] = 1 + Math.floor(random() * 100);
    gives[i] = Math.floor(random() * 50);
  }

  const near = neighbours();
  const layout = new Int16Array(PLACES + 1).fill(NONE);
  const boost = new Float64Array((PLACES + 1) * RATES);
  const totals = new Float64Array(RATES);

  /** Counts what lies on a place, or with -1 no longer counts it. */
  const count = (place: number, sign: 1 | -1): void => {
    if (place >= BOARD) {
      return;
    }
    const item = layout[place]! * RATES;
    for (let rate = 0; rate < RATES; rate++) {
      totals[rate]! +=
        sign * own[item + rate]! * (100 + boost[place * RATES + rate]!);
    }
    for (let i = 0; i < NEAR; i++) {
      const other = near[place * NEAR + i]!;
      const otherItem = layout[other]! * RATES;
      for (let rate = 0; rate < RATES; rate++) {
        const given = sign * gives[item + rate]!;
        boost[other * RATES + rate]! += given;
        totals[rate]! += own[otherItem + rate]! * given;
      }
    }
  };
  const swap = (place: number, other: number): void => {
    const item = layout[place]!;
    const otherItem = layout[other]!;
    count(place, -1);
    layout[place] = NONE;
    count(other, -1);
    layout[other] = item;
    count(other, 1);
    layout[place] = otherItem;
    count(place, 1);
  };
  const score = (): number =>
    Math.log(totals[0]!) + Math.log(totals[1]!) + 4 * Math.log(totals[2]!);

  for (let place = 0; place < PLACES; place++) {
    layout[place] = place;
    count(place, 1);
  }

  const start = score();
  let value = start;
  let heat = HOT;
  for (let step = 0; step < steps; step++) {
    if (step % 256 === 0) {
      heat = HOT * (COLD / HOT) ** (step / steps);
    }
    const place = Math.floor(random() * BOARD);
    const other = Math.floor(random() * PLACES);
    if (place === other) {
      continue;
    }
    swap(place, other);
    const next = score();
    if (next >= value || random() < Math.exp((next - value) / heat)) {
      value = next;
    } else {
      swap(place, other);
    }
  }

  // Counted again from nothing, so none of the work can be left out.
  totals.fill(0);
  boost.fill(0);
  const ended = layout.slice();
  layout.fill(NONE);
  for (let place = 0; place < PLACES; place++) {
    layout[place] = ended[place]!;
    count(place, 1);
  }
  if (score() !== value) {
    throw new Error(`the reference work ends at ${value}, not ${score()}`);
  }
  return { start, end: value };
};

/** The four places beside each place of the board. */
const neighbours = (): Int16Array => {
  const near = new Int16Array(BOARD * NEAR).fill(OUTSIDE);
  for (let place = 0; place < BOARD; place++) {
    const column = place % COLUMNS;
    near.set(
      [
        column > 0 ? place - 1 : OUTSIDE,
        column < COLUMNS - 1 ? place + 1 : OUTSIDE,
        place >= COLUMNS ? place - COLUMNS : OUTSIDE,
        place < BOARD - COLUMNS ? place + COLUMNS : OUTSIDE,
      ],
      place * NEAR
    );
  }
  return near;
};

/** Its own source of random numbers: the planners share `seeded`. */
const xorshift = (state: number) => (): number => {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return (state >>> 0) / 2 ** 32;
};
