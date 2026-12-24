// What the Construction page shows of a Save (#512), as plain data. The page's
// worker works it out (ADR 0014): it parses the whole Save and counts the Cog
// board.
import { parseConstructionSave } from "@/parsers/construction-save";
import { lockedCogSlots, openingHours } from "@/shared/construction/cog-slots";
import {
  BOARD_PLACES,
  type Boosts,
  COLUMNS,
  type ConstructionCogs,
  constructionCogs,
  EMPTY,
  EXCOGIA_OFFSETS,
  excogiaOffset,
  layCogs,
  type Rates,
  SIDE_FROM,
  SPARE_FROM,
} from "@/shared/construction/rules";
import type { ConstructionSave } from "@/types/construction-save";
import { type JobsGlance, jobsGlance } from "./jobs-glance";

/** The Cogs as they lie in one layout, counted: today's, and later a plan's. */
export type LaidBoard = {
  /** The id on each place; -1 for none. */
  layout: number[];
  rates: Rates;
  /** What each of the 96 places of the Cog board is boosted by. */
  boosts: Boosts[];
  /** The four places of every joined Excogia square. */
  squares: number[][];
};

export type LockGlance = {
  slot: number;
  /** Where it is, as an index of `CogO`. */
  place: number;
  price: number;
  filled: number;
  full: boolean;
  hasFlag: boolean;
  takesFlag: boolean;
  /** Hours until it opens when the Flags stand on the cheapest places and
   *  move on at once. Infinity with a Flaggy rate of 0; null where no Flag may
   *  stand. */
  hours: number | null;
};

export type ConstructionGlance = {
  /** When the game wrote the Save by its own clock, ms. */
  savedAt: number | null;
  /** Whether the Codex opens Construction for the character played last. */
  open: boolean | null;
  sideColumnsOpen: boolean | null;
  cogs: ConstructionCogs;
  today: LaidBoard;
  /** Which rates are only the least they can be, as a part of them could not
   *  be read. */
  atLeast: Record<keyof Rates, boolean>;
  /** In the order the Flags take them. */
  locks: LockGlance[];
  /** The places whose lock cannot be read. */
  unreadLocks: number[];
  flags: { standing: number; notPlaced: number; unread: number };
  jobs: JobsGlance;
};

const joinedSquares = (
  { cogs }: ConstructionCogs,
  layout: readonly number[]
): number[][] =>
  layout
    .slice(0, BOARD_PLACES - COLUMNS)
    .flatMap((_, first) =>
      first % COLUMNS < COLUMNS - 1 &&
      EXCOGIA_OFFSETS.every(
        (offset) =>
          excogiaOffset(cogs[layout[first + offset]!] ?? null) === offset
      )
        ? [EXCOGIA_OFFSETS.map((offset) => first + offset)]
        : []
    );

export const layBoard = (
  cogs: ConstructionCogs,
  layout?: ArrayLike<number>
): LaidBoard => {
  const board = layCogs(cogs, layout);
  const laid = [...board.layout];
  return {
    layout: laid,
    rates: board.rates(),
    boosts: Array.from({ length: BOARD_PLACES }, (_, place) =>
      board.boostsAt(place)
    ),
    squares: joinedSquares(cogs, laid),
  };
};

export const glanceOf = (save: ConstructionSave): ConstructionGlance => {
  const cogs = constructionCogs(save);
  const slots = lockedCogSlots(save);
  const hours = openingHours(slots, layCogs(cogs).flagRate);
  const flagged = new Set(save.flags);
  const cogUnread = cogs.unknown.cogs.some(
    (id) => id < SPARE_FROM || id >= SIDE_FROM
  );
  const { gameClock } = save.daily;
  const today = layBoard(cogs);
  return {
    savedAt: gameClock === null ? null : gameClock * 1000,
    open: save.open,
    sideColumnsOpen: save.sideColumnsOpen,
    cogs,
    today,
    atLeast: {
      buildRate: cogUnread,
      constructionExp: cogUnread,
      flaggyRate: cogUnread || cogs.unknown.gemFlaggyRate,
    },
    locks: slots.map((slot) => ({
      ...slot,
      full: slot.filled >= slot.price,
      hasFlag: flagged.has(slot.slot),
      hours: hours.get(slot.slot) ?? null,
    })),
    unreadLocks: [...save.board, ...save.sideColumns].flatMap(
      ({ open, place }) => (open === null ? [place] : [])
    ),
    flags: {
      standing: save.flags.filter((flag) => typeof flag === "number").length,
      notPlaced: save.flags.filter((flag) => flag === "none").length,
      unread: save.flags.filter((flag) => flag === null).length,
    },
    jobs: jobsGlance(save, cogs, today.rates),
  };
};

/** Whether the account has any Cog at all. */
export const hasCogs = ({ today }: ConstructionGlance): boolean =>
  today.layout.some((id) => id !== EMPTY);

/** The glance at a Save's text; null when it holds no Construction. */
export const readGlance = (rawJson: string): ConstructionGlance | null => {
  const save = parseConstructionSave(JSON.parse(rawJson));
  return save === null ? null : glanceOf(save);
};
