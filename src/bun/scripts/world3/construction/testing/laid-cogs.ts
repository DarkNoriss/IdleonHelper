// Where the Cogs lie in the simulated Cogs tab, and what each place and the
// totals show for it, by the rules module. A drag lets two places change.

import { sparePage } from "../../../../../shared/construction/cog-drags";
import { isMaker } from "../../../../../shared/construction/cog-moves";
import {
  constructionCogs,
  EMPTY,
  layCogs,
  PLACES,
} from "../../../../../shared/construction/rules";
import {
  boardTotals,
  type Total,
} from "../../../../../shared/construction/totals";
import type { ConstructionSave } from "../../../../../types/construction-save";
import type { Point, SlotRead } from "../../../../game/game";
import { cogPoint } from "../cog-places";

export type LaidOptions = {
  save: ConstructionSave;
  layout: readonly number[];
  /** What the screen gives in place of a total. */
  prints?: (total: Total, value: number) => number;
};

type View = { shelf: boolean; page: number; printsBuild: boolean };

/** A number as the game prints it, "Big". */
export const big = (n: number): string => {
  if (n < 1000) {
    return String(Math.floor(n));
  }
  const power = Math.floor(Math.log10(n));
  if (power >= 21) {
    return `${Math.floor((n / 10 ** power) * 100) / 100}e${power}`;
  }
  const unit = Math.floor(power / 3);
  const digits = 2 - (power % 3);
  const step = 10 ** digits;
  return `${Math.ceil((n / 1000 ** unit) * step - 1e-9) / step}${["", "K", "M", "B", "T", "Q", "QQ"][unit]}`;
};

const hash = (text: string): number => Number(Bun.hash.crc32(text)) | 1;

const LINES: Record<number, [Total, string]> = {
  387: ["buildRate", "/HR"],
  430: ["playerExp", "%"],
  473: ["flaggyRate", "/HR"],
};

export const createLaidCogs = ({ save, layout, prints }: LaidOptions) => {
  const account = constructionCogs(save);
  const board = layCogs(account, layout);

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
      : big(cog.own.buildRate * (1 + board.boostsAt(place).buildRate / 100));
  };

  return {
    board,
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
      return `${big(prints?.(line[0], value) ?? value)}${line[1]}`;
    },
  };
};
