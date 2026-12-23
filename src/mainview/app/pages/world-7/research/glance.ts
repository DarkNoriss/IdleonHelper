// What the Research page shows of a Save (#405), as plain data. The page's
// worker works it out (ADR 0014): it parses the whole Save.
import { parseResearch } from "@/parsers/research";
import { parseWhereabouts } from "@/parsers/whereabouts";
import type { Reach } from "@/shared/research/due";
import { OBSERVATION_MAPS, type ObservationMap } from "@/shared/research/maps";
import {
  canTurnShapes,
  expToNextLevel,
  insightToNextLevel,
  isSquareOpen,
  openObservations,
  owned,
  type ResearchBonus,
  type ResearchBonuses,
  type SavedAccount,
} from "@/shared/research/rules";
import {
  EXP_SQUARES,
  OBSERVATIONS,
  SHAPES,
  SQUARES,
} from "@/shared/research/tables";
import {
  missingOnes,
  type NotOnTrip,
  type TripCharacter,
  characterOf,
  reachOf,
} from "@/shared/research/trip";
import type { RawJson } from "@/types/raw-json";
import type { GridShape, LensKind, ResearchData } from "@/types/research";
import type { Whereabouts } from "@/types/whereabouts";

export type ObservationGlance = {
  observation: number;
  name: string;
  found: boolean;
  /** Open to the active character; null when its level is not known. */
  open: boolean | null;
  insightLevel: number;
  /** Share of the way to the next Insight level, 0 to 1. */
  insightProgress: number;
  /** null for a kind the app does not know. */
  lenses: (LensKind | null)[];
};

export type MissingObservation = {
  observation: number;
  name: string;
  /** The roll that finds it, or any higher one. */
  roll: number;
  map: ObservationMap | null;
  /** Why a trip leaves it out; null when it does not. */
  notOnTrip: NotOnTrip | null;
};

export type SquareGlance = {
  index: number;
  name: string;
  level: number;
  maxLevel: number;
  isExp: boolean;
  /** The Grid shape that raises it. */
  shape: number | null;
  /** Open and below its highest level: it takes a Research Point. */
  takesPoint: boolean;
};

export type ShapeGlance = {
  shape: number;
  name: string;
  percent: number;
  squares: number;
  expSquares: number;
};

export type ResearchGlance = {
  /** What the plans and the measuring start from; null when the active
   *  character's Research level is not known. */
  saved: SavedAccount | null;
  /** When the game wrote the Save by its own clock, ms (the envelope's
   *  `lastUpdated` is only when the app got it, ADR 0011). */
  savedAt: number | null;
  /** When the app got the Save, by our clock. */
  receivedAt: number | null;
  /** The active character's Research level. */
  level: number | null;
  levelProgress: number | null;
  /** The character with the highest level, when that is above the active
   *  one's. */
  higher: { character: number; level: number } | null;
  rollsLeft: number | null;
  secondsToReset: number | null;
  observations: ObservationGlance[];
  /** Open and not found, in the order a trip goes for them. */
  missing: MissingObservation[];
  character: TripCharacter;
  reach: Reach;
  /** Every Lens, by kind. */
  lenses: Map<LensKind | null, number>;
  lensesOnNone: number;
  /** Earned, but not in the Save before the Research screen opens. */
  lensesWaiting: number;
  squares: SquareGlance[];
  shapes: ShapeGlance[];
  /** Where those Grid shapes lie. */
  shapePlaces: GridShape[];
  /** With each of `countedAsZero` at 0, so there may be more. */
  pointsLeft: number | null;
  countedAsZero: ResearchBonus[];
  canTurnShapes: boolean;
  /** null when the chest cannot be read. */
  hourItemsInChest: number | null;
};

/** What the Save gives the rules so far; they name the rest as missing. */
const bonusesOf = ({ companions }: ResearchData): ResearchBonuses =>
  companions === null
    ? {}
    : {
        kingDoot: companions[0].bonus,
        companion54: companions[54].bonus,
        companion55: companions[55].bonus,
        companion153: companions[153].bonus,
        companion153Upgraded: companions[153].upgraded ? 1 : 0,
      };

const share = (part: number, whole: number): number =>
  whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;

const observationsOf = (
  { observations, lenses }: ResearchData,
  open: number | null
): ObservationGlance[] => {
  // A closed one is shown too when it is found or holds a Lens, which it is
  // when a character with a higher level played before.
  const shown = Math.min(
    OBSERVATIONS.length,
    Math.max(
      open ?? 0,
      observations.findLastIndex(({ found }) => found) + 1,
      ...lenses.map(({ observation }) => (observation ?? -1) + 1)
    )
  );
  return OBSERVATIONS.slice(0, shown).map(({ name }, o) => {
    const { found, insightLevel, insightExp } = observations[o] ?? {
      found: false,
      insightLevel: 0,
      insightExp: 0,
    };
    return {
      observation: o,
      name,
      found,
      open: open === null ? null : o < open,
      insightLevel,
      insightProgress: share(insightExp, insightToNextLevel(o, insightLevel)),
      lenses: lenses
        .filter(({ observation }) => observation === o)
        .map(({ kind }) => kind),
    };
  });
};

const missingOf = (
  research: ResearchData,
  whereabouts: Whereabouts | null
): MissingObservation[] =>
  missingOnes(research, whereabouts, { notSeen: [], found: [] }).map(
    ({ observation, roll, map, notOnTrip }) => ({
      observation,
      name: OBSERVATIONS[observation]!.name,
      roll,
      map: OBSERVATION_MAPS.get(map) ?? null,
      notOnTrip,
    })
  );

const countByKind = (kinds: (LensKind | null)[]) => {
  const counts = new Map<LensKind | null, number>();
  for (const kind of kinds) {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return counts;
};

export const glanceOf = (
  research: ResearchData,
  whereabouts: Whereabouts | null,
  receivedAt: number | null
): ResearchGlance => {
  const { activeCharacter, characters, observations } = research;
  const level = activeCharacter?.level ?? null;
  const exp = activeCharacter?.exp ?? null;
  const open =
    level === null ? null : openObservations({ level, observations });
  const squares = [...SQUARES].map(([index, { name, maxLevel }]) => {
    const square = research.squares[index] ?? { level: 0, shape: null };
    return {
      index,
      name,
      level: square.level,
      maxLevel,
      isExp: EXP_SQUARES.includes(index),
      shape: square.shape,
      takesPoint:
        square.level < maxLevel && isSquareOpen(research.squares, index),
    };
  });
  const saved: SavedAccount | null =
    activeCharacter === null || level === null
      ? null
      : {
          character: activeCharacter.character,
          clock: research.gameClock,
          account: {
            level,
            exp: exp ?? 0,
            squares: research.squares,
            observations,
            lenses: research.lenses,
            bonuses: bonusesOf(research),
            conditions: research.conditions,
          },
        };
  const account = saved === null ? null : owned(saved.account);
  const shapesSeen = Math.max(
    account?.value.shapes ?? 0,
    ...squares.map(({ shape }) => (shape ?? -1) + 1)
  );
  const best = characters.reduce<ResearchGlance["higher"]>(
    (found, { character, level: own }) =>
      own !== null && own > (found?.level ?? level ?? Infinity)
        ? { character, level: own }
        : found,
    null
  );
  const ownedLenses = Object.values(account?.value.lenses ?? {}).reduce(
    (sum, n) => sum + n,
    0
  );
  return {
    saved,
    savedAt: research.gameClock === null ? null : research.gameClock * 1000,
    receivedAt,
    level,
    levelProgress:
      level === null || level < 1 || exp === null
        ? null
        : share(exp, expToNextLevel(level)),
    higher: best,
    rollsLeft: research.rollsLeft,
    secondsToReset: research.secondsToReset,
    observations: observationsOf(research, open),
    missing: missingOf(research, whereabouts),
    character: characterOf(research, whereabouts),
    reach: reachOf(research, whereabouts),
    lenses: countByKind(research.lenses.map(({ kind }) => kind)),
    lensesOnNone: research.lenses.filter(
      ({ observation }) => observation === null
    ).length,
    lensesWaiting: Math.max(0, ownedLenses - research.lenses.length),
    squares,
    shapes: SHAPES.slice(0, shapesSeen).map(({ name, percent }, shape) => {
      const raised = squares.filter((square) => square.shape === shape);
      return {
        shape,
        name,
        percent,
        squares: raised.length,
        expSquares: raised.filter(({ isExp }) => isExp).length,
      };
    }),
    shapePlaces: research.shapes.slice(0, shapesSeen),
    pointsLeft: account?.value.pointsLeft ?? null,
    countedAsZero: account?.missing ?? [],
    canTurnShapes: level !== null && canTurnShapes(level),
    hourItemsInChest: research.hourItemsInChest,
  };
};

/** The glance at a Save's text; null when it holds no Research. */
export const readGlance = (rawJson: string): ResearchGlance | null => {
  const save: unknown = JSON.parse(rawJson);
  const research = parseResearch(save);
  const { lastUpdated } = save as RawJson;
  return research === null
    ? null
    : glanceOf(research, parseWhereabouts(save), lastUpdated ?? null);
};
