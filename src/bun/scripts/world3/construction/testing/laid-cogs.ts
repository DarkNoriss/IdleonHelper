// Where the Cogs lie in the simulated Cogs tab, and what each place and the
// totals show for it, by the rules module. A drag lets two places change.

import {
  SPARE_PAGE,
  sparePage,
} from "../../../../../shared/construction/cog-drags";
import { isMaker } from "../../../../../shared/construction/cog-moves";
import {
  constructionCogs,
  EMPTY,
  layCogs,
  PLACES,
  type RuleCog,
  SPARE_FROM,
} from "../../../../../shared/construction/rules";
import {
  boardTotals,
  gameNumber,
  type Total,
} from "../../../../../shared/construction/totals";
import type { ConstructionSave } from "../../../../../types/construction-save";
import type { Point, SlotRead } from "../../../../game/game";
import {
  type LetterSpacing,
  lettersOf,
  type NumberMode,
  numberCorner,
  spareNumber,
} from "../cog-numbers";
import { cogPoint } from "../cog-places";

export type LaidOptions = {
  save: ConstructionSave;
  layout: readonly number[];
  /** What the screen gives in place of a total. */
  prints?: (total: Total, value: number) => number;
  /** How close the letters on a Cog stand; both are seen in the game. */
  letterSpacing?: LetterSpacing;
};

type View = { shelf: boolean; page: number; printsBuild: boolean };

const hash = (text: string): number => Number(Bun.hash.crc32(text)) | 1;

const LINES: Record<number, [Total, string]> = {
  387: ["buildRate", "/HR"],
  430: ["playerExp", "%"],
  473: ["flaggyRate", "/HR"],
};

export const createLaidCogs = ({
  save,
  layout,
  prints,
  letterSpacing = 0,
}: LaidOptions) => {
  const account = constructionCogs(save);
  let board = layCogs(account, layout);

  const isInView = (place: number, { shelf, page }: View): boolean => {
    const spare = sparePage(place);
    if (spare !== null) {
      return spare === page - 1;
    }
    return isMaker(place)
      ? shelf
      : !shelf || cogPoint(place).x > 326 || cogPoint(place).x < 156;
  };
  const placeAt = (
    { x, y }: Point,
    view: View,
    reach: number
  ): number | null => {
    for (let place = 0; place < PLACES; place++) {
      const at = cogPoint(place);
      if (
        isInView(place, view) &&
        Math.abs(at.x - x) <= reach &&
        Math.abs(at.y - y) <= reach
      ) {
        return place;
      }
    }
    return null;
  };

  const printed = (place: number): string => {
    const cog = account.cogs[board.layout[place]!]!;
    return cog.small || isMaker(place)
      ? ""
      : gameNumber(
          cog.own.buildRate * (1 + board.boostsAt(place).buildRate / 100)
        );
  };

  return {
    /** Where every Cog lies now. */
    get board() {
      return board;
    },
    trashAt: (point: Point, view: View): number | null => {
      const place = placeAt(point, view, 20);
      if (place === null || board.layout[place] === EMPTY) {
        return null;
      }
      board = layCogs(account, Array.from(board.layout).with(place, EMPTY));
      return place;
    },
    cogAt: (place: number): RuleCog | null =>
      board.layout[place] === EMPTY
        ? null
        : account.cogs[board.layout[place]!]!,
    /** The letter of a number on a Spare place, by its first column. */
    letter: ({ x, y }: Point, page: number, mode: NumberMode): string => {
      for (let i = 0; i < SPARE_PAGE; i++) {
        const place = SPARE_FROM + (page - 1) * SPARE_PAGE + i;
        const corner = numberCorner(place);
        const id = board.layout[place]!;
        const cog = id === EMPTY ? null : account.cogs[id]!;
        if (cog && !cog.small && corner.y === y) {
          const at = lettersOf(
            spareNumber(cog, mode),
            corner.right,
            letterSpacing
          ).find((one) => one.x === x);
          if (at !== undefined) {
            return at.letter;
          }
        }
      }
      return "";
    },
    drag: (from: Point, to: Point, view: View): [number, number] | null => {
      const a = placeAt(from, view, 14);
      const b = placeAt(to, view, 14);
      if (a === null || b === null || board.layout[a] === EMPTY) {
        return null;
      }
      board.swap(a, b);
      return [a, b];
    },
    /** One strip of the picture on a place, or of the number over it. */
    strip: (point: Point, view: View): SlotRead | null => {
      for (let place = 0; place < PLACES; place++) {
        const at = cogPoint(place);
        const dy = point.y - at.y + (place >= 228 ? 6 : 5);
        if (
          !isInView(place, view) ||
          at.x - 1 !== point.x ||
          ![-9, -3, 3, 9, 15, 20].includes(dy)
        ) {
          continue;
        }
        const id = board.layout[place]!;
        const none = { value: null, best: 99, nextBest: 99, nearest: 0 };
        if (id === EMPTY) {
          return {
            ...none,
            hsv: { h: 13, s: 148, v: 50 + (place % 7) },
            bright: 0,
            mask: 0,
          };
        }
        const { name } = account.cogs[id]!;
        // Two characters can wear the same.
        const looks = name.startsWith("Player") ? "Player" : name;
        const number = dy > 9 && view.printsBuild ? printed(place) : "";
        return {
          ...none,
          hsv: { h: Math.abs(hash(looks)) % 180, s: 200, v: 200 },
          bright: 60,
          mask: hash(`${looks} ${dy} ${number}`),
        };
      }
      return null;
    },
    /** The line of a total that starts on this row. */
    total: (y: number): string | null => {
      const line = LINES[y];
      if (line === undefined) {
        return null;
      }
      const totals = boardTotals(save, account, board.layout);
      if ("unknown" in totals) {
        throw new Error(totals.unknown);
      }
      const value = totals[line[0]];
      return `${gameNumber(prints?.(line[0], value) ?? value)}${line[1]}`;
    },
  };
};
