// Experiment for #292 (not for main): Swaps on disjoint pairs of unequal
// Tiers, so one read tells exactly which drags the game lost.
import { COLUMNS, slotName } from "@/shared/sushi/board";
import type { DragOptions } from "../../game/game";
import { logger } from "../../utils/index";
import { defineScript } from "../define-script";
import {
  boardRequest,
  slotPositions,
  slotState,
} from "./sushi-station/board-reader";
import { SUSHI_DRAG_OPTIONS } from "./sushi-station/sushi-station-constants";

type Condition = { drag: DragOptions; capture?: boolean; single?: boolean };

const instant = true;
/** `t:<hold>:<gap>` presses and moves together. */
const conditionOf = (name: string): Condition => {
  const known: Record<string, Condition> = {
    base: { drag: SUSHI_DRAG_OPTIONS },
    capture: { drag: SUSHI_DRAG_OPTIONS, capture: true },
    longHold: {
      drag: {
        instant,
        stepSize: -1,
        holdTime: 27,
        stepDelay: 123,
        interval: 27,
      },
    },
    longGap: {
      drag: {
        instant,
        stepSize: -1,
        holdTime: 27,
        stepDelay: 27,
        interval: 150,
      },
    },
    together: {
      drag: { instant, stepSize: -2, holdTime: 47, interval: 47 },
    },
    single: { drag: SUSHI_DRAG_OPTIONS, single: true },
  };
  const t = name.match(/^t:(\d+):(\d+)(:single)?$/);
  if (t) {
    return {
      drag: {
        instant,
        stepSize: -2,
        holdTime: Number(t[1]),
        interval: Number(t[2]),
      },
      single: t[3] !== undefined,
    };
  }
  const found = known[name];
  if (!found) {
    throw new Error(`unknown condition ${name}`);
  }
  return found;
};

const shuffled = <T>(list: readonly T[]): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};

const PAIRS = 12;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const dragTiming = defineScript<[number, string[]]>({
  id: "dev.dragTiming",
  name: "Debug: drag timing (#292)",
  run: async ({ game, token, args: [rounds, names] }) => {
    const points = slotPositions();
    const request = boardRequest(points);
    const readOnce = async (): Promise<(number | null)[]> =>
      (await game.readSlots(request)).slots.map((s) => {
        const state = slotState(s);
        return state.kind === "tier"
          ? state.tier
          : state.kind === "unreadable"
            ? -1
            : null;
      });
    /** Two equal reads with nothing unreadable. */
    const board = async (): Promise<(number | null)[]> => {
      let last = "";
      for (let i = 0; i < 20; i++) {
        token.throwIfCancelled();
        const now = await readOnce();
        const text = JSON.stringify(now);
        if (text === last && !now.includes(-1)) {
          return now;
        }
        last = text;
        await sleep(120);
      }
      throw new Error("the Board does not settle");
    };

    const start = await board();
    logger.log(`drag-timing: start ${JSON.stringify(start)}`);
    let current = start;
    const swapped = (from: number, to: number, b: (number | null)[]) => {
      const next = [...b];
      [next[from], next[to]] = [next[to]!, next[from]!];
      return next;
    };

    const pass = async (
      name: string,
      condition: Condition,
      pairs: readonly (readonly [number, number])[]
    ): Promise<void> => {
      const before = current;
      const lost: number[] = [];
      let capturing = condition.capture === true;
      let captures = 0;
      const capture = (async () => {
        while (capturing) {
          await game.readSlots({ ...request, positions: [points[0]!] });
          captures++;
          await sleep(150);
        }
      })();
      const from = Date.now();
      try {
        for (const [i, [a, b]] of pairs.entries()) {
          token.throwIfCancelled();
          if (!condition.single) {
            await game.drag(points[a]!, points[b]!, condition.drag);
            continue;
          }
          const previous = (await game.readSlots(request)).slots;
          await game.drag(points[a]!, points[b]!, condition.drag);
          const read = await game.readSlots({
            ...request,
            until: { previous, watch: [a, b], timeoutMs: 1000 },
          });
          if (read.timedOut) {
            lost.push(i);
          }
        }
      } finally {
        capturing = false;
        await capture;
      }
      const sentMs = Date.now() - from;
      await sleep(450);
      const after = await board();
      let expected = before;
      const seen: number[] = [];
      for (const [i, [a, b]] of pairs.entries()) {
        if (after[a] === before[a] && after[b] === before[b]) {
          seen.push(i);
        } else {
          expected = swapped(a, b, expected);
        }
      }
      logger.log(
        `drag-timing: pass ${JSON.stringify({ name, from, sentMs, n: pairs.length, lost: seen, ...(condition.single ? { late: lost } : {}), captures, pairs: pairs.map(([a, b]) => `${slotName(a)}>${slotName(b)}`) })}`
      );
      current = after;
      if (JSON.stringify(expected) !== JSON.stringify(after)) {
        throw new Error(
          `unexpected Board: ${after.map((t, i) => (t === expected[i] ? "" : `${slotName(i)} ${t}/${expected[i]} `)).join("")}(read/expected)`
        );
      }
    };

    /** Tiers at a Slot and around it: a drag one Slot off cannot Merge. */
    const around = (at: number): Set<number> => {
      const near = new Set<number>();
      for (let row = -1; row <= 1; row++) {
        for (let column = -1; column <= 1; column++) {
          const c = (at % COLUMNS) + column;
          const tier = current[at + row * COLUMNS + column];
          if (c >= 0 && c < COLUMNS && typeof tier === "number") {
            near.add(tier);
          }
        }
      }
      return near;
    };

    try {
      if (rounds === 0) {
        // The first drag on a new build: one Swap there and back.
        const full = current.flatMap((t, i) => (t === null ? [] : [i]));
        const pair = full
          .flatMap((a) => full.map((b): [number, number] => [a, b]))
          .find(
            ([a, b]) =>
              Math.abs((a % COLUMNS) - (b % COLUMNS)) >= 3 &&
              [...around(a)].every((t) => !around(b).has(t))
          );
        if (pair === undefined) {
          throw new Error("no pair that is safe one Slot off");
        }
        await pass("first", conditionOf("t:80:120"), [pair]);
        await pass("first", conditionOf("t:80:120"), [pair]);
      }
      for (let round = 0; round < rounds; round++) {
        for (const name of shuffled(names)) {
          const free = shuffled(
            current.flatMap((t, i) => (t === null ? [] : [i]))
          );
          const pairs: [number, number][] = [];
          while (pairs.length < PAIRS && free.length > 1) {
            const a = free.pop()!;
            const j = free.findIndex((b) => current[b] !== current[a]);
            if (j >= 0) {
              pairs.push([a, free.splice(j, 1)[0]!]);
            }
          }
          const condition = conditionOf(name);
          await pass(name, condition, pairs);
          await pass(name, condition, pairs);
        }
      }
    } finally {
      if (!token.isCancelled()) {
        // Back to the start Board, one read per Swap.
        for (let i = 0; i < 200; i++) {
          current = await board();
          const at = current.findIndex((t, k) => t !== start[k]);
          if (at < 0) {
            logger.log(`drag-timing: restored with ${i} drags`);
            break;
          }
          const other = current.findIndex(
            (t, k) => t === start[at] && t !== start[k]
          );
          if (other < 0) {
            logger.log("drag-timing: cannot restore: a sushi is gone");
            break;
          }
          await game.drag(points[at]!, points[other]!, {
            instant,
            stepSize: -1,
            holdTime: 80,
            stepDelay: 80,
            interval: 120,
          });
          await sleep(500);
        }
      }
    }
  },
});
