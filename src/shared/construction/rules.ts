/**
 * The rules of the Cog board (ADR 0063): one pure copy for the Script, the
 * planning worker and the page. What every Cog gives and boosts, and the
 * three rates of any board.
 *
 * A Cog is known by its **id**: the place it has in the Save (`CogO`). A
 * layout says which id lies on each of those 252 places, so a drag is a swap
 * of two places.
 *
 * @see docs/game-data/construction.md
 */
import type {
  Cog,
  CogKind,
  CogPlace,
  CogShape,
  ConstructionSave,
  SmallCog,
} from "@/types/construction-save";

export const COLUMNS = 12;
export const ROWS = 8;
/** Places 0 to 95 are the Cog board. */
export const BOARD_PLACES = COLUMNS * ROWS;
/** From here on Cogs lie on Spare places; before them come the makers. */
export const SPARE_FROM = 108;
/** From here on they lie in the Side columns. */
export const SIDE_FROM = 228;
export const PLACES = 252;
/** On a layout: no Cog there. */
export const EMPTY = -1;

export type Rates = {
  buildRate: number;
  /** Of all characters on the board and at the makers together. */
  constructionExp: number;
  /** What each Flag gets, before the boost of a Cog beside it. */
  flaggyRate: number;
};

/** In percent. */
export type Boosts = Rates & {
  /** On the fill of a Flag that stands there. */
  flags: number;
};

export type RuleCog = {
  id: number;
  name: string;
  kind: CogKind | "player" | "small";
  /** False when a number of it could not be read. What is missing counts as
   *  0, so such a Cog is not one to move or to trash. */
  known: boolean;
  /** What it adds by itself. For a Player cog that is without the Small cogs,
   *  the boosts of its place and the board's EXP percent, which its numbers
   *  in the Save hold. */
  own: Rates & {
    /** Percent on the EXP of every character. */
    boardExp: number;
  };
  /** What it gives each Cog or Flag in its shape. A Yin Cog has none here, as
   *  it boosts only while its Excogia square is joined. */
  boosts: Boosts;
  shape: CogShape | "none";
  /** What a Small cog adds in a Side column; null for any other Cog. */
  small: { rate: SmallCog["rate"]; percent: number } | null;
};

export type ConstructionCogs = {
  /** By id; null where the Save has no Cog. */
  readonly cogs: readonly (RuleCog | null)[];
  /** As the Cogs lie in the Save. */
  readonly layout: readonly number[];
  /** Times the Flaggy rate, from the gem shop. */
  readonly flaggyUpgrade: number;
  /** What could not be read and counts as nothing. */
  readonly unknown: { cogs: number[]; gemFlaggyRate: boolean };
};

// ── Shapes ──────────────────────────────────────────────────────────────────

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

type Offset = readonly [right: number, down: number];

const AROUND: readonly Offset[] = range(-2, 2).flatMap((right) =>
  range(-2, 2)
    .filter((down) => {
      const steps = Math.abs(right) + Math.abs(down);
      return steps > 0 && steps <= 2;
    })
    .map((down): Offset => [right, down])
);

/** 2 deep and 3 wide. */
const block = (turn: (deep: number, wide: number) => Offset): Offset[] =>
  [1, 2].flatMap((deep) => range(-1, 1).map((wide) => turn(deep, wide)));

const OFFSETS: Record<CogShape, readonly Offset[]> = {
  adjacent: AROUND.filter(([x, y]) => Math.abs(x) + Math.abs(y) === 1),
  diagonal: AROUND.filter(([x, y]) => Math.abs(x) === 1 && Math.abs(y) === 1),
  left: block((deep, wide) => [-deep, wide]),
  right: block((deep, wide) => [deep, wide]),
  up: block((deep, wide) => [wide, -deep]),
  down: block((deep, wide) => [wide, deep]),
  corners: [-2, 2].flatMap((x) => [-2, 2].map((y): Offset => [x, y])),
  around: AROUND,
  row: range(1 - COLUMNS, COLUMNS - 1).map((x): Offset => [x, 0]),
  column: range(1 - ROWS, ROWS - 1).map((y): Offset => [0, y]),
  everything: range(1 - COLUMNS, COLUMNS - 1).flatMap((x) =>
    range(1 - ROWS, ROWS - 1).map((y): Offset => [x, y])
  ),
};

const reach = (offsets: readonly Offset[], place: number): Uint8Array => {
  const column = place % COLUMNS;
  const row = Math.floor(place / COLUMNS);
  return Uint8Array.from(
    offsets
      .map(([right, down]): Offset => [column + right, row + down])
      .filter(([x, y]) => x >= 0 && x < COLUMNS && y >= 0 && y < ROWS)
      .map(([x, y]) => y * COLUMNS + x)
      .filter((reached) => reached !== place)
  );
};

const NOWHERE = new Uint8Array(0);

const REACH = Object.fromEntries(
  Object.entries(OFFSETS).map(([shape, offsets]) => [
    shape,
    range(0, BOARD_PLACES - 1).map((place) => reach(offsets, place)),
  ])
) as Record<CogShape, Uint8Array[]>;

/** The places of the Cog board that a Cog of this shape boosts from `place`. */
export const boostedPlaces = (
  shape: CogShape | "none",
  place: number
): Readonly<Uint8Array> =>
  shape === "none" ? NOWHERE : (REACH[shape][place] ?? NOWHERE);

// ── Cogs whose numbers follow a rule ────────────────────────────────────────

/** Percent a Small cog adds to its rate from a Side column. */
export const smallCogPercent = ({
  rate,
  level,
}: Pick<SmallCog, "rate" | "level">): number =>
  Math.round(
    { flaggyRate: 2, buildRate: 4, constructionExp: 1 }[rate] *
      (25 + 25 * level ** 2) *
      (1 + level / 5)
  );

/** What every Yang Cog boosts at the best Construction level of all
 *  characters. */
export const yangBoosts = (
  bestLevel: number
): { buildRate: number; constructionExp: number } => {
  const share = bestLevel / (bestLevel + 80);
  return {
    buildRate: Math.floor(50 + 120 * share),
    constructionExp: Math.floor(50 + 160 * share),
  };
};

/** What every Yin Cog adds at the best Construction level of all characters. */
export const yinNumbers = (
  bestLevel: number
): { buildRate: number; flaggyRate: number; boardExp: number } => {
  const step = [15, 40, 70].filter((level) => bestLevel >= level).length;
  const n =
    2.5 *
    (3 ** step + 0.25 * (bestLevel / 3 + 0.7) ** (1.4 + 0.05 * step)) *
    (1.5 + 0.5 * step);
  return {
    buildRate: Math.floor(n),
    flaggyRate: Math.floor(n ** 0.8),
    boardExp: Math.max(2, Math.floor(n ** 0.4 + 10 * Math.log10(n) - 5)),
  };
};

/** The four pieces of an Excogia square, by how far each lies from the first. */
const EXCOGIA: Readonly<Record<string, number>> = {
  CogZA00: 0,
  CogZA01: 1,
  CogZA02: COLUMNS,
  CogZA03: COLUMNS + 1,
};
export const EXCOGIA_OFFSETS: readonly number[] = Object.values(EXCOGIA);
/** How far this piece lies from the first of its joined square; null for any
 *  other Cog. */
export const excogiaOffset = (cog: RuleCog | null): number | null =>
  (cog && EXCOGIA[cog.name]) ?? null;
/** The four places of every joined Excogia square of a layout. */
export const joinedSquares = (
  { cogs }: ConstructionCogs,
  layout: ArrayLike<number>
): number[][] =>
  range(0, BOARD_PLACES - COLUMNS - 1).flatMap((first) =>
    first % COLUMNS < COLUMNS - 1 &&
    EXCOGIA_OFFSETS.every(
      (offset) =>
        excogiaOffset(cogs[layout[first + offset]!] ?? null) === offset
    )
      ? [EXCOGIA_OFFSETS.map((offset) => first + offset)]
      : []
  );
/** What each piece of a joined square gives every other Cog, in percent. */
const EXCOGIA_BUILD_RATE = 1.25;
const EXCOGIA_EXP = 20;
/** What a whole square gives them. */
export const EXCOGIA_BOOSTS = {
  buildRate: EXCOGIA_OFFSETS.length * EXCOGIA_BUILD_RATE,
  constructionExp: EXCOGIA_OFFSETS.length * EXCOGIA_EXP,
};

// ── The account's Cogs ──────────────────────────────────────────────────────

const NO_RATES: Rates = { buildRate: 0, constructionExp: 0, flaggyRate: 0 };
const NO_BOOSTS: Boosts = { ...NO_RATES, flags: 0 };

/** The Cogs of a Save as the rules count them. */
export const constructionCogs = (save: ConstructionSave): ConstructionCogs => {
  const cogs: (RuleCog | null)[] = Array.from({ length: PLACES }, () => null);
  for (const { place, cog } of allPlaces(save)) {
    cogs[place] = cog === "empty" ? null : ruleCog(place, cog);
  }
  const { gemFlaggyRate } = save.bonuses;
  const stored: ConstructionCogs = {
    cogs,
    layout: cogs.map((cog, place) => (cog ? place : EMPTY)),
    flaggyUpgrade: 1 + 0.5 * (gemFlaggyRate ?? 0),
    unknown: {
      cogs: cogs.flatMap((cog) => (cog && !cog.known ? [cog.id] : [])),
      gemFlaggyRate: gemFlaggyRate === null,
    },
  };
  const asSaved = layCogs(stored);
  return {
    ...stored,
    cogs: cogs.map((cog) =>
      cog?.kind === "player" ? withoutBoosts(cog, asSaved) : cog
    ),
  };
};

/** A Player cog's own numbers: what the board it was saved on gave is off.
 *  That the EXP of one on a Spare place holds the board's percent too, as at a
 *  maker, is a guess. */
const withoutBoosts = (cog: RuleCog, asSaved: CogBoard): RuleCog => {
  const { boardExp, sideColumns } = asSaved.percents();
  const { constructionExp } = asSaved.boostsAt(cog.id);
  return {
    ...cog,
    own: {
      ...cog.own,
      buildRate: cog.own.buildRate / times(sideColumns.buildRate),
      flaggyRate: cog.own.flaggyRate / times(sideColumns.flaggyRate),
      constructionExp:
        cog.own.constructionExp /
        times(constructionExp) /
        times(boardExp) /
        times(sideColumns.constructionExp),
    },
  };
};

const times = (percent: number): number => 1 + percent / 100;

const allPlaces = (save: ConstructionSave): CogPlace[] => [
  ...save.board,
  ...save.makers.flatMap(({ places }) => places),
  ...save.sparePlaces,
  ...save.sideColumns,
];

/** One Cog with its numbers as the Save has them. */
const ruleCog = (id: number, cog: Cog | null): RuleCog => {
  const plain: RuleCog = {
    id,
    name: cog?.name ?? "",
    kind: cog?.kind ?? "unknown",
    known: false,
    own: { ...NO_RATES, boardExp: 0 },
    boosts: NO_BOOSTS,
    shape: "none",
    small: null,
  };
  if (cog?.kind === "small") {
    return {
      ...plain,
      known: true,
      small: { rate: cog.rate, percent: smallCogPercent(cog) },
    };
  }
  const numbers = cog?.numbers;
  if (!numbers) {
    return plain;
  }
  return {
    ...plain,
    known: Object.values(numbers).every((number) => number !== null),
    own: {
      buildRate: numbers.buildRate ?? 0,
      constructionExp: numbers.constructionExp ?? 0,
      flaggyRate: numbers.flaggyRate ?? 0,
      boardExp: numbers.boardExp ?? 0,
    },
    // The Save has a Yin Cog's boost for the square it was in.
    ...(plain.name in EXCOGIA
      ? {}
      : {
          boosts: {
            buildRate: numbers.boostBuildRate ?? 0,
            constructionExp: numbers.boostExp ?? 0,
            flaggyRate: numbers.boostFlaggyRate ?? 0,
            flags: numbers.boostFlags ?? 0,
          },
          shape: numbers.shape ?? "none",
        }),
  };
};

// ── The Cog board ───────────────────────────────────────────────────────────

export type CogBoard = {
  /** The id on each of the 252 places. It follows the swaps. */
  readonly layout: Readonly<Int16Array>;
  /** Where the Cog with this id lies now. */
  placeOf(id: number): number;
  /** Lets two places change what lies on them. It does not ask whether the
   *  game would: a Small cog counts only in a Side column, a character on the
   *  board or at a maker, and any other Cog only on the board. */
  swap(place: number, other: number): void;
  rates(): Rates;
  /** What the Cog, or Flag, on this place of the board is boosted by. */
  boostsAt(place: number): Boosts;
  /** What a Flag on this Cog slot (`CogSlot.slot`) gains an hour. */
  flagRate(slot: number): number;
  /** What counts for the whole board. */
  percents(): { boardExp: number; sideColumns: Rates };
};

/**
 * Lays Cogs, as they lie in the Save or by another layout, and counts them.
 * A planner scores boards with `swap` and `rates`: a swap touches only the
 * places the two Cogs boost, and `rates` is one pass over the board. The sums
 * kept between swaps are of whole percents and quarters, so they do not drift.
 */
export const layCogs = (
  { cogs, layout: start, flaggyUpgrade }: ConstructionCogs,
  layout: ArrayLike<number> = start
): CogBoard => {
  const own = {
    build: numbersOf(cogs, (cog) => cog.own.buildRate),
    exp: numbersOf(cogs, (cog) => cog.own.constructionExp),
    flaggy: numbersOf(cogs, (cog) => cog.own.flaggyRate),
    boardExp: numbersOf(cogs, (cog) => cog.own.boardExp),
  };
  const player = Uint8Array.from(cogs, (cog) => Number(cog?.kind === "player"));
  const piece = cogs.map(excogiaOffset);
  const firstPieces = piece.flatMap((offset, id) => (offset === 0 ? [id] : []));

  const at = new Int16Array(PLACES).fill(EMPTY);
  const where = new Int16Array(PLACES).fill(EMPTY);
  /** Boosts by place, in percent. */
  const build = new Float64Array(BOARD_PLACES);
  const exp = new Float64Array(BOARD_PLACES);
  const flaggy = new Float64Array(BOARD_PLACES);
  const flags = new Float64Array(BOARD_PLACES);
  const side: Rates = { ...NO_RATES };
  let boardExp = 0;
  let joined: number[] = [];

  /** Counts a Cog on a place, or with `sign` -1 no longer. */
  const count = (id: number, place: number, sign: 1 | -1): void => {
    const cog = id === EMPTY ? null : cogs[id];
    if (!cog) {
      return;
    }
    if (cog.small) {
      if (place >= SIDE_FROM) {
        side[cog.small.rate] += sign * cog.small.percent;
      }
      return;
    }
    if (place >= BOARD_PLACES) {
      return;
    }
    boardExp += sign * own.boardExp[id]!;
    if (cog.shape === "none") {
      return;
    }
    const { boosts } = cog;
    for (const reached of REACH[cog.shape][place]!) {
      build[reached]! += sign * boosts.buildRate;
      exp[reached]! += sign * boosts.constructionExp;
      flaggy[reached]! += sign * boosts.flaggyRate;
      flags[reached]! += sign * boosts.flags;
    }
  };

  const countSquare = (first: number, sign: 1 | -1): void => {
    for (const offset of EXCOGIA_OFFSETS) {
      for (const reached of REACH.everything[first + offset]!) {
        build[reached]! += sign * EXCOGIA_BUILD_RATE;
        exp[reached]! += sign * EXCOGIA_EXP;
      }
    }
  };

  const isJoined = (first: number): boolean =>
    first >= 0 &&
    first < BOARD_PLACES - COLUMNS &&
    first % COLUMNS < COLUMNS - 1 &&
    EXCOGIA_OFFSETS.every((offset) => {
      const id = at[first + offset]!;
      return id !== EMPTY && piece[id] === offset;
    });

  const part = (): void => {
    for (const first of joined) {
      countSquare(first, -1);
    }
    joined = [];
  };
  const join = (): void => {
    joined = firstPieces.map((id) => where[id]!).filter(isJoined);
    for (const first of joined) {
      countSquare(first, 1);
    }
  };

  const put = (id: number, place: number): void => {
    at[place] = id;
    if (id !== EMPTY) {
      where[id] = place;
    }
    count(id, place, 1);
  };

  for (let place = 0; place < PLACES; place++) {
    const id = layout[place] ?? EMPTY;
    if (id !== EMPTY && where[id] !== EMPTY) {
      throw new Error(`Cog ${id} lies on two places of the layout`);
    }
    put(id, place);
  }
  join();

  const board: CogBoard = {
    layout: at,
    placeOf: (id) => where[id] ?? EMPTY,
    swap: (place, other) => {
      const id = at[place]!;
      const otherId = at[other]!;
      if (id === otherId) {
        return;
      }
      const pieces =
        (id !== EMPTY && piece[id] !== null) ||
        (otherId !== EMPTY && piece[otherId] !== null);
      if (pieces) {
        part();
      }
      count(id, place, -1);
      count(otherId, other, -1);
      put(otherId, place);
      put(id, other);
      if (pieces) {
        join();
      }
    },
    rates: () => {
      let characterBuild = 0;
      let characterFlaggy = 0;
      let characterExp = 0;
      let otherBuild = 0;
      let otherFlaggy = 0;
      for (let place = 0; place < BOARD_PLACES; place++) {
        const id = at[place]!;
        if (id === EMPTY) {
          continue;
        }
        const cogBuild = own.build[id]! * (1 + build[place]! / 100);
        const cogFlaggy = own.flaggy[id]! * (1 + flaggy[place]! / 100);
        if (player[id]) {
          characterBuild += cogBuild;
          characterFlaggy += cogFlaggy;
          characterExp += own.exp[id]! * (1 + exp[place]! / 100);
        } else {
          otherBuild += cogBuild;
          otherFlaggy += cogFlaggy;
        }
      }
      for (let place = BOARD_PLACES; place < SPARE_FROM; place++) {
        const id = at[place]!;
        if (id !== EMPTY) {
          characterExp += own.exp[id]!;
        }
      }
      return {
        buildRate: characterBuild * times(side.buildRate) + otherBuild,
        constructionExp:
          characterExp * times(side.constructionExp) * times(boardExp),
        flaggyRate:
          (characterFlaggy * times(side.flaggyRate) + otherFlaggy) *
          flaggyUpgrade,
      };
    },
    boostsAt: (place) => ({
      buildRate: build[place] ?? 0,
      constructionExp: exp[place] ?? 0,
      flaggyRate: flaggy[place] ?? 0,
      flags: flags[place] ?? 0,
    }),
    // A slot from 96 on is in a Side column, which no shape reaches.
    flagRate: (slot) => board.rates().flaggyRate * times(flags[slot] ?? 0),
    percents: () => ({ boardExp, sideColumns: { ...side } }),
  };
  return board;
};

const numbersOf = (
  cogs: ConstructionCogs["cogs"],
  number: (cog: RuleCog) => number
): Float64Array => Float64Array.from(cogs, (cog) => (cog ? number(cog) : 0));
