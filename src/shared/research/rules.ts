/**
 * The Research rules (ADR 0051, 0056): one pure copy for the Script, the
 * planning worker and the page. It takes plain data and knows no Save
 * format, no screen and no clock. Hours are paid hours: hours of the game's
 * clock with the game open.
 *
 * The rules describe the game as its code has it, so a Lens counts wherever
 * it lies on an open Observation. Where a Lens may be put is the planner's.
 *
 * @see docs/game-data/research.md
 */
import type {
  GridSquare,
  Lens,
  LensKind,
  Observation,
  ResearchCharacter,
  SquareConditions,
} from "@/types/research";
import {
  ALL_GRID_SQUARE,
  COLUMNS,
  OBSERVATIONS,
  SHAPES,
  SQUARES,
} from "./tables";

/**
 * What other features add to Research, each as the game's own bonus gives
 * it: a percent or a number, or 1 for one that is only owned or not. The
 * names are the game's, as docs/game-data/research.md uses them.
 */
export type ResearchBonus =
  // every Grid bonus, in percent
  | "kingDoot"
  | "companion55"
  | "cloud71"
  | "cloud72"
  | "cloud76"
  | "sushi53"
  // Kaleidoscopes and Insight
  | "emporium46"
  | "jelly7"
  | "jelly25"
  // type 1 Stickers, a part of the Research multiplier
  | "stickers"
  | "crowns"
  | "event37"
  | "superbit62"
  | "menagerie22"
  // Button bonus 0 with companion 147, but before square 125, in percent
  | "button0"
  // Lenses
  | "minehead2"
  | "minehead12"
  | "minehead20"
  | "event33"
  | "event34"
  | "companion153"
  | "sushi8"
  // Grid shapes
  | "banM"
  | "event36"
  | "companion54"
  | "loreBoss7"
  // Research Points
  | "companion153Upgraded"
  | "sushi3"
  | "sushi13"
  | "sailing37"
  | "tasks63"
  | "jelly4"
  | "jelly57"
  | "banK"
  | "event64"
  | "mastery2"
  | "mastery4";

/** One left out or null could not be read: it counts as 0 and the answer
 *  names it. */
export type ResearchBonuses = Readonly<
  Partial<Record<ResearchBonus, number | null>>
>;

export type PlacedLens = Pick<Lens, "kind" | "observation">;

export type ResearchAccount = {
  /** The active character's Research level, and its EXP towards the next. */
  readonly level: number;
  readonly exp: number;
  readonly squares: readonly GridSquare[];
  readonly observations: readonly Observation[];
  readonly lenses: readonly PlacedLens[];
  readonly bonuses: ResearchBonuses;
  /** What the game last counted for squares 94 and 112, when that is known.
   *  Left out: as if the Research screen had just been opened. */
  readonly counted?: CountedTotals;
  /** Left out: not known. */
  readonly conditions?: SquareConditions;
};

/** The game keeps these two totals in memory and counts them again only when
 *  the Research screen opens, the finds also when square 112 is bought. The
 *  Save does not hold them, so new Insight levels and finds may be in it
 *  while squares 94 and 112 do not pay for them yet. */
export type CountedTotals = {
  /** Insight levels of all open Observations, for square 94. */
  readonly insightLevels: number;
  /** Open Observations found, for square 112. */
  readonly finds: number;
};

/** An answer, with the bonuses it needed and had to count as 0. */
export type Answer<T> = { value: T; missing: ResearchBonus[] };

type Read = (bonus: ResearchBonus) => number;

const answer = <T>(
  bonuses: ResearchBonuses,
  work: (read: Read) => T
): Answer<T> => {
  const missing = new Set<ResearchBonus>();
  const value = work((bonus) => {
    const known = bonuses[bonus] ?? null;
    if (known === null) {
      missing.add(bonus);
    }
    return known ?? 0;
  });
  return { value, missing: [...missing] };
};

const percent = (value: number): number => 1 + value / 100;

const reached = (level: number, step: number): number =>
  level >= step ? 1 : 0;

const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

// ── Levels ──────────────────────────────────────────────────────────────────

/** The game's server variable `A_ResXP`. */
const LEVEL_COST_GROWTH = 1.01;

/** Research EXP the next level costs a character at `level`. */
export const expToNextLevel = (level: number): number =>
  10 * Math.max(0, level - 1) +
  10 *
    (1 + level ** (1 + 0.04 * level) / 10) *
    1.1 ** level *
    LEVEL_COST_GROWTH ** Math.max(0, level - 20);

/** Insight EXP the next Insight level of an Observation costs. */
export const insightToNextLevel = (
  observation: number,
  insightLevel: number
): number =>
  (2 + 0.7 * observation) *
    (1.75 + observation / 200) ** insightLevel *
    (1 + observation ** 2 / 100) +
  insightLevel;

// ── The Research grid ───────────────────────────────────────────────────────

/** The factor on every Grid bonus. `others` is the rest of its percent. */
export const allGridFactor = (
  allGridSquareLevel: number,
  kingDoot: number,
  others: number
): number =>
  Math.max(1, percent(others + 5 * Math.min(1, allGridSquareLevel * kingDoot)));

/** A Grid square's bonus. The one number a level gives, before what the game
 *  multiplies some of them by (levels of Insight, crowns, finds). */
export const gridBonus = (
  square: GridSquare,
  base: number,
  allGrid: number
): number =>
  base *
  square.level *
  percent(square.shape === null ? 0 : (SHAPES[square.shape]?.percent ?? 0)) *
  allGrid;

type GridBonuses = (index: number) => number;

/** Every Grid square's bonus on this account, by index. */
const gridOf = (
  { squares }: Pick<ResearchAccount, "squares">,
  read: Read
): GridBonuses => {
  const allGridLevel = squares[ALL_GRID_SQUARE]?.level ?? 0;
  const allGrid = allGridFactor(
    allGridLevel,
    allGridLevel >= 1 ? read("kingDoot") : 0,
    read("companion55") +
      read("cloud71") +
      read("cloud72") +
      read("cloud76") +
      read("sushi53")
  );
  return (index) => {
    const square = squares[index];
    const info = SQUARES.get(index);
    return square && info ? gridBonus(square, info.base, allGrid) : 0;
  };
};

/** The bonus of one Grid square with its Grid shape. */
export const squareBonus = (
  account: Pick<ResearchAccount, "squares" | "bonuses">,
  index: number
): Answer<number> =>
  answer(account.bonuses, (read) => gridOf(account, read)(index));

const START_SQUARES: readonly number[] = [109, 110, 129, 130];
/** Whether the player can select a Grid square: a start square, one with a
 *  level, or one beside a square with a level. */
export const isSquareOpen = (
  squares: readonly GridSquare[],
  index: number
): boolean => {
  const bought = (at: number): boolean => (squares[at]?.level ?? 0) >= 1;
  if (!SQUARES.has(index)) {
    return false;
  }
  const column = index % COLUMNS;
  return (
    START_SQUARES.includes(index) ||
    bought(index) ||
    bought(index - COLUMNS) ||
    bought(index + COLUMNS) ||
    (column > 0 && bought(index - 1)) ||
    (column < COLUMNS - 1 && bought(index + 1))
  );
};

/** Whether the game sells the next level of a Grid square now. It sells none
 *  before the player's first Lens lies on an Observation. */
export const canBuySquare = (
  squares: readonly GridSquare[],
  index: number,
  { pointsLeft, lensPlaced }: { pointsLeft: number; lensPlaced: boolean }
): boolean =>
  lensPlaced &&
  pointsLeft >= 1 &&
  isSquareOpen(squares, index) &&
  (squares[index]?.level ?? 0) < (SQUARES.get(index)?.maxLevel ?? 0);

// ── What a level opens and the account owns ─────────────────────────────────

/** How many Observations are open, from the first. A player who has not found
 *  the first one has only that. */
export const openObservations = ({
  level,
  observations,
}: Pick<ResearchAccount, "level" | "observations">): number => {
  if (level < 1) {
    return 0;
  }
  if (!observations[0]?.found) {
    return 1;
  }
  return Math.min(
    OBSERVATIONS.length,
    5 * Math.floor((level + 10) / 10) -
      Math.floor(level / 20) -
      Math.floor(level / 30) -
      Math.floor(level / 50)
  );
};

/** How many Lenses fit on one Observation. */
export const lensesPerObservation = (level: number): number =>
  1 + reached(level, 40) + reached(level, 70) + reached(level, 120);

/** Whether the character can turn Grid shapes. */
export const canTurnShapes = (level: number): boolean => level >= 90;

export type Owned = {
  lenses: Record<LensKind, number>;
  shapes: number;
  /** Research Points left to spend, as the formula has them. Below 0 when a
   *  missing bonus gave points that are spent. */
  pointsLeft: number;
};

const MAX_LENSES = 80;
const MAX_SHAPES = 10;

/** What the account owns at its level. */
export const owned = (account: ResearchAccount): Answer<Owned> =>
  answer(account.bonuses, (read) => {
    const { level, squares } = account;
    const levelOf = (index: number): number => squares[index]?.level ?? 0;
    const opticalMonocle = levelOf(91);
    const kaleidoscope = levelOf(72) + read("event33");
    const lenses = Math.min(
      MAX_LENSES,
      1 +
        kaleidoscope +
        opticalMonocle +
        read("minehead2") +
        read("minehead12") +
        read("minehead20") +
        read("event34") +
        read("companion153") +
        read("sushi8") +
        reached(level, 10) +
        reached(level, 100) +
        reached(level, 130) +
        reached(level, 140)
    );
    const from20 = (bonus: ResearchBonus): number =>
      Math.min(1, Math.floor(level / 20) * read(bonus));
    const pointsPerTen = 1 + reached(level, 60) + levelOf(50);
    const pointsEarned =
      level +
      Math.floor(level / 10) * pointsPerTen +
      10 * read("companion153") +
      5 * read("companion153Upgraded") +
      read("sushi3") +
      read("sushi13") +
      Math.min(10, Math.round(read("sailing37"))) +
      read("tasks63") +
      read("jelly4") +
      read("jelly57") +
      5 * read("banK") +
      read("event64") +
      read("mastery2") +
      read("mastery4");
    return {
      lenses: {
        magnifyingGlass: lenses - kaleidoscope - opticalMonocle,
        opticalMonocle,
        kaleidoscope,
      },
      shapes: Math.min(
        MAX_SHAPES,
        read("banM") +
          read("event36") +
          from20("companion54") +
          from20("loreBoss7") +
          reached(level, 20) +
          reached(level, 30) +
          reached(level, 50) +
          reached(level, 80) +
          reached(level, 110)
      ),
      pointsLeft:
        Math.floor(pointsEarned) - sum(squares.map((square) => square.level)),
    };
  });

// ── What the Lenses earn ────────────────────────────────────────────────────

/** Observations a row on the Research screen. */
const ROW = 8;

/** The Observations a Kaleidoscope on `observation` strengthens. */
export const neighbours = (observation: number): number[] => [
  ...(observation % ROW === 0 ? [] : [observation - 1]),
  ...(observation % ROW === ROW - 1 ? [] : [observation + 1]),
  ...(observation < ROW ? [] : [observation - ROW]),
  observation + ROW,
];

/** What one Magnifying Glass on an Observation counts, before every bonus. */
export const observationBase = (observation: number): number =>
  (4 + observation / 2 + Math.floor(observation / 4)) *
    (1 + observation ** (1 + (0.4 * observation) / 15) / 10) +
  observation ** 1.5 +
  1.5 * observation;

type LensCounts = { glasses: number; monocles: number; kaleidoscopes: number };

/** For every open Observation the Lenses on it, and the Kaleidoscopes beside
 *  it. One on an Observation that is not open still strengthens its
 *  neighbours, as in the game. */
const countLenses = (account: ResearchAccount): LensCounts[] => {
  const counts = Array.from({ length: openObservations(account) }, () => ({
    glasses: 0,
    monocles: 0,
    kaleidoscopes: 0,
  }));
  for (const { kind, observation } of account.lenses) {
    if (observation === null) {
      continue;
    }
    const on = counts[observation];
    if (kind === "kaleidoscope") {
      for (const neighbour of neighbours(observation)) {
        const beside = counts[neighbour];
        if (beside) {
          beside.kaleidoscopes++;
        }
      }
    } else if (on && kind === "magnifyingGlass") {
      on.glasses++;
    } else if (on && kind === "opticalMonocle") {
      on.monocles++;
    }
  }
  return counts;
};

/** What one Kaleidoscope adds to a neighbour, as a share. */
const kaleidoscopeShare = (grid: GridBonuses, read: Read): number =>
  (30 + grid(52) + grid(72) + 6 * read("emporium46") + read("jelly25")) / 100;

/** What one Magnifying Glass on an open Observation counts with its Insight. */
const glassOf = (
  { observations }: ResearchAccount,
  grid: GridBonuses,
  o: number
): number =>
  observationBase(o) * percent(grid(93) * (observations[o]?.insightLevel ?? 0));

const lensSumOf = (
  account: ResearchAccount,
  grid: GridBonuses,
  read: Read
): number => {
  const share = kaleidoscopeShare(grid, read);
  return sum(
    countLenses(account).map(
      ({ glasses, kaleidoscopes }, o) =>
        glasses * glassOf(account, grid, o) * (1 + share * kaleidoscopes)
    )
  );
};

/** Research EXP per hour of the Lenses before the Research multiplier. The
 *  rate on screen divided by it is that multiplier (ADR 0051). */
export const lensSum = (account: ResearchAccount): Answer<number> =>
  answer(account.bonuses, (read) =>
    lensSumOf(account, gridOf(account, read), read)
  );

/** Insight EXP per hour of one Optical Monocle, the same everywhere. */
const monocleOf = (grid: GridBonuses, read: Read): number =>
  3 *
  percent(grid(91) + grid(92)) *
  percent(35 * read("emporium46")) *
  percent(read("jelly7"));

const insightOf = (
  account: ResearchAccount,
  grid: GridBonuses,
  read: Read
): number[] => {
  const share = kaleidoscopeShare(grid, read);
  const perMonocle = monocleOf(grid, read);
  return countLenses(account).map(
    ({ monocles, kaleidoscopes }) =>
      monocles * perMonocle * (1 + share * kaleidoscopes)
  );
};

/** Insight EXP per hour, by open Observation. The Research multiplier does
 *  not touch it. */
export const insightPerHour = (account: ResearchAccount): Answer<number[]> =>
  answer(account.bonuses, (read) =>
    insightOf(account, gridOf(account, read), read)
  );

// ── The Research multiplier ─────────────────────────────────────────────────

/** The two measured numbers (ADR 0051). They belong to the account they were
 *  measured on. */
export type MeasuredMultiplier = {
  multiplier: number;
  /** The Additive part in percent points: 1639 when the sum multiplies
   *  Research EXP by `1 + 1639/100`. */
  additivePart: number;
};

/** The parts of the Research multiplier a plan can change, worked out. */
type MultiplierParts = {
  /** Percent points in the Additive part. */
  additive: number;
  /** Factors of their own, multiplied. */
  factors: number;
};

const multiplierParts = (
  account: ResearchAccount,
  grid: GridBonuses,
  read: Read
): MultiplierParts => {
  const open = account.observations.slice(0, openObservations(account));
  const { insightLevels, finds } = account.counted ?? {
    insightLevels: sum(open.map((observation) => observation.insightLevel)),
    finds: open.filter((observation) => observation.found).length,
  };
  // The game's worth of one type 1 Sticker is 5%.
  const stickers =
    5 *
    read("stickers") *
    percent(
      (grid(68) > 0 ? grid(68) * read("crowns") : 0) + 30 * read("event37")
    ) *
    percent(20 * read("superbit62"));
  const ownFactor = read("menagerie22") >= 1;
  return {
    additive:
      (ownFactor ? 0 : stickers) +
      grid(31) +
      grid(50) +
      grid(51) +
      grid(90) +
      grid(110) +
      grid(94) * insightLevels +
      grid(112) * finds,
    factors:
      (ownFactor ? percent(stickers) : 1) *
      percent(grid(70)) *
      percent(read("button0") * percent(grid(125))),
  };
};

/** What is left of the Research multiplier without the parts a plan can
 *  change, so it holds for any other Lenses, Grid shapes, squares and Insight. */
export type OutsideMultiplier = {
  /** Percent points of the Additive part from outside a plan. */
  otherAdditive: number;
  /** Every other factor, multiplied. */
  otherFactors: number;
};

/** Takes the parts a plan can change out of a multiplier measured on
 *  `account`. */
export const splitMultiplier = (
  account: ResearchAccount,
  { multiplier, additivePart }: MeasuredMultiplier
): Answer<OutsideMultiplier> =>
  answer(account.bonuses, (read) => {
    const parts = multiplierParts(account, gridOf(account, read), read);
    return {
      otherAdditive: additivePart - parts.additive,
      otherFactors: multiplier / (percent(additivePart) * parts.factors),
    };
  });

const expOf = (
  account: ResearchAccount,
  { otherAdditive, otherFactors }: OutsideMultiplier,
  grid: GridBonuses,
  read: Read
): number => {
  const parts = multiplierParts(account, grid, read);
  return (
    lensSumOf(account, grid, read) *
    percent(otherAdditive + parts.additive) *
    parts.factors *
    otherFactors
  );
};

/** Research EXP per hour of an account with its layout. */
export const expPerHour = (
  account: ResearchAccount,
  multiplier: OutsideMultiplier
): Answer<number> =>
  answer(account.bonuses, (read) =>
    expOf(account, multiplier, gridOf(account, read), read)
  );

/** What each Lens gives on its own. A layout's rates are their sum: every
 *  Kaleidoscope beside a Lens adds `kaleidoscopeShare` of it. */
export type LensValues = {
  /** Research EXP per hour of one Magnifying Glass, by open Observation. */
  glass: number[];
  /** Insight EXP per hour of one Optical Monocle, on any Observation. */
  monocle: number;
  kaleidoscopeShare: number;
};

/** What a planner needs to compare layouts of the account's Lenses. */
export const lensValues = (
  account: ResearchAccount,
  { otherAdditive, otherFactors }: OutsideMultiplier
): Answer<LensValues> =>
  answer(account.bonuses, (read) => {
    const grid = gridOf(account, read);
    const { additive, factors } = multiplierParts(account, grid, read);
    const multiplier =
      percent(otherAdditive + additive) * factors * otherFactors;
    return {
      glass: Array.from(
        { length: openObservations(account) },
        (_, o) => glassOf(account, grid, o) * multiplier
      ),
      monocle: monocleOf(grid, read),
      kaleidoscopeShare: kaleidoscopeShare(grid, read),
    };
  });

// ── The multiplier from two Saves ───────────────────────────────────────────

export type SavedAccount = {
  /** The active character's index: its gear is a part of the multiplier. */
  character: number;
  account: ResearchAccount;
  /** The game's clock at the Save, in seconds; null when it is not known.
   *  Used only when the Insight EXP cannot tell the paid time. */
  clock: number | null;
};

export type MultiplierRefusal =
  | "character"
  | "level"
  | "squares"
  | "observations"
  | "lenses"
  | "bonuses"
  /** The Research screen was opened between them and counted anew. */
  | "counted"
  /** No Research EXP can be earned with this layout. */
  | "nothingEarned"
  /** The second Save is not later, or how much later cannot be told. */
  | "noTimePassed";

export type MultiplierFromSaves =
  | {
      ok: true;
      multiplier: number;
      paidSeconds: number;
      missing: ResearchBonus[];
    }
  | { ok: false; refused: MultiplierRefusal };

const sameList = <T>(
  a: readonly T[],
  b: readonly T[],
  same: (a: T, b: T) => boolean
): boolean =>
  a.length === b.length && a.every((value, i) => same(value, b[i] as T));

/** The Lenses that count, whichever slot each is in. */
const placement = ({ lenses }: ResearchAccount): string[] =>
  lenses
    .filter((lens) => lens.kind !== null && lens.observation !== null)
    .map((lens) => `${lens.kind} ${lens.observation}`)
    .sort();

const difference = (
  before: SavedAccount,
  after: SavedAccount
): MultiplierRefusal | null => {
  const [a, b] = [before.account, after.account];
  if (before.character !== after.character) {
    return "character";
  }
  if (a.level !== b.level) {
    return "level";
  }
  if (
    !sameList(
      a.squares,
      b.squares,
      (x, y) => x.level === y.level && x.shape === y.shape
    )
  ) {
    return "squares";
  }
  if (
    !sameList(
      a.observations,
      b.observations,
      (x, y) => x.found === y.found && x.insightLevel === y.insightLevel
    )
  ) {
    return "observations";
  }
  if (!sameList(placement(a), placement(b), (x, y) => x === y)) {
    return "lenses";
  }
  if (
    a.counted?.insightLevels !== b.counted?.insightLevels ||
    a.counted?.finds !== b.counted?.finds
  ) {
    return "counted";
  }
  const named = new Set(
    [a, b].flatMap(({ bonuses }) => Object.keys(bonuses) as ResearchBonus[])
  );
  return [...named].every(
    (bonus) => (a.bonuses[bonus] ?? null) === (b.bonuses[bonus] ?? null)
  )
    ? null
    : "bonuses";
};

const SECONDS_PER_HOUR = 3600;

/**
 * The Research multiplier from two Saves of one layout: the Research EXP
 * gained over the time paid. The paid time comes from the Insight EXP
 * gained, or from the clock when no Optical Monocle earns or a bonus of the
 * Insight rate is missing: Jelly 7 alone would make the time 1.4 times too
 * long. Refused when anything that changes the rate differs.
 *
 * It is right for the time between the two Saves. Two Saves cannot tell
 * whether an Insight level or a find from before them was counted yet
 * (CountedTotals): without `counted`, a rate predicted from it can be too
 * low for the time after the Research screen next opens.
 */
export const multiplierFromSaves = (
  before: SavedAccount,
  after: SavedAccount
): MultiplierFromSaves => {
  const refused = difference(before, after);
  if (refused !== null) {
    return { ok: false, refused };
  }
  const lenses = lensSum(before.account);
  if (lenses.value <= 0) {
    return { ok: false, refused: "nothingEarned" };
  }
  const insight = insightPerHour(before.account);
  const insightRate = sum(insight.value);
  const insightGained = sum(
    insight.value.map((rate, o) =>
      rate > 0
        ? (after.account.observations[o]?.insightExp ?? 0) -
          (before.account.observations[o]?.insightExp ?? 0)
        : 0
    )
  );
  const paidSeconds =
    insightRate > 0 && insight.missing.length === 0
      ? (insightGained / insightRate) * SECONDS_PER_HOUR
      : before.clock === null || after.clock === null
        ? 0
        : after.clock - before.clock;
  const expGained = after.account.exp - before.account.exp;
  if (paidSeconds <= 0 || expGained <= 0) {
    return { ok: false, refused: "noTimePassed" };
  }
  return {
    ok: true,
    multiplier: (expGained * SECONDS_PER_HOUR) / paidSeconds / lenses.value,
    paidSeconds,
    missing: lenses.missing,
  };
};

/** Insight EXP gained between two Saves, by Observation, with what the levels
 *  on the way cost. */
export const insightGained = (
  before: ResearchAccount,
  after: ResearchAccount
): number[] =>
  after.observations.map((is, o) => {
    const was = before.observations[o];
    if (was === undefined) {
      return 0;
    }
    let total = is.insightExp - was.insightExp;
    for (let at = was.insightLevel; at < is.insightLevel; at++) {
      total += insightToNextLevel(o, at);
    }
    return total;
  });

/** The rise of Research EXP between two Saves of a character, with what the
 *  levels on the way cost. */
export const researchGained = (
  before: ResearchAccount,
  after: ResearchAccount
): number => {
  let total = after.exp - before.exp;
  for (let { level } = before; level < after.level; level++) {
    total += expToNextLevel(level);
  }
  return total;
};

/**
 * Seconds of Research paid between two Saves of one layout, or null when they
 * do not tell. Unlike the multiplier it stands a new Insight or Research level
 * on the way: the EXP a level cost counts too. The rate is the first Save's,
 * so where a new level raises the Insight rate it is a little too long.
 */
export const paidSecondsBetween = (
  before: SavedAccount,
  after: SavedAccount
): number | null => {
  const { level, observations, counted } = before.account;
  const refused = difference(before, {
    ...after,
    account: { ...after.account, level, observations, counted },
  });
  if (refused !== null) {
    return null;
  }
  const { value: rates, missing } = insightPerHour(before.account);
  const rate = sum(rates);
  if (rate <= 0 || missing.length > 0) {
    const clocks =
      before.clock === null || after.clock === null
        ? 0
        : after.clock - before.clock;
    return clocks > 0 ? clocks : null;
  }
  const gained = sum(
    insightGained(before.account, after.account).map((gain, o) =>
      (rates[o] ?? 0) > 0 ? gain : 0
    )
  );
  return gained > 0 ? (gained / rate) * SECONDS_PER_HOUR : null;
};

// ── Playing an account forward ──────────────────────────────────────────────

/** Raises every level whose EXP is there already: EXP left over from an
 *  earlier payout counts also where no Monocle lies any more. */
const settle = (account: ResearchAccount): ResearchAccount => {
  let { level, exp } = account;
  while (level >= 1 && exp >= expToNextLevel(level)) {
    exp -= expToNextLevel(level);
    level++;
  }
  const open = openObservations({ ...account, level });
  const observations = account.observations.map((observation, o) => {
    let { insightLevel, insightExp } = observation;
    while (o < open && insightExp >= insightToNextLevel(o, insightLevel)) {
      insightExp -= insightToNextLevel(o, insightLevel);
      insightLevel++;
    }
    return { ...observation, insightLevel, insightExp };
  });
  return { ...account, level, exp, observations };
};

export type Played = {
  account: ResearchAccount;
  /** Research EXP earned on the way, that spent on levels too. */
  earned: number;
};

/**
 * The account after `hours` paid hours in which nobody changes a thing: its
 * Insight and its level grow, and the rate with them. What a new level would
 * let the player do is left undone. With `counted` the Research screen stays
 * shut the whole time, so squares 94 and 112 do not grow; without it they
 * count each new Insight level at once.
 */
export const playForward = (
  start: ResearchAccount,
  multiplier: OutsideMultiplier,
  hours: number
): Answer<Played> =>
  answer(start.bonuses, (read) => {
    let account = settle(start);
    let earned = 0;
    let left = hours;
    while (left > 0) {
      const { level, exp, observations } = account;
      const grid = gridOf(account, read);
      const rate = expOf(account, multiplier, grid, read);
      const insight = insightOf(account, grid, read);
      const untilLevel =
        rate > 0 ? (expToNextLevel(level) - exp) / rate : Infinity;
      const untilInsight = observations.map((observation, o) =>
        (insight[o] ?? 0) > 0
          ? (insightToNextLevel(o, observation.insightLevel) -
              observation.insightExp) /
            (insight[o] ?? 0)
          : Infinity
      );
      const step = Math.min(left, untilLevel, ...untilInsight);
      // A level reached is set, not added up: a sum just below its cost would
      // never get there.
      account = settle({
        ...account,
        exp: untilLevel <= step ? expToNextLevel(level) : exp + rate * step,
        observations: observations.map((observation, o) => ({
          ...observation,
          insightExp:
            (untilInsight[o] ?? Infinity) <= step
              ? insightToNextLevel(o, observation.insightLevel)
              : observation.insightExp + (insight[o] ?? 0) * step,
        })),
      });
      earned += rate * step;
      left -= step;
    }
    return { account, earned };
  });

export type HigherLevel = { character: number; level: number };

/** The character with the highest Research level, when that is above the active
 *  one's: the game goes by the active character's. null too when that is not
 *  known. */
export const higherLevel = (
  characters: readonly ResearchCharacter[],
  activeLevel: number | null
): HigherLevel | null =>
  characters.reduce<HigherLevel | null>(
    (found, { character, level }) =>
      level !== null && level > (found?.level ?? activeLevel ?? Infinity)
        ? { character, level }
        : found,
    null
  );
