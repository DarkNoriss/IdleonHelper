// The common way in for a screen of any Script. Its steps, lost clicks and
// tries are tested with Construction, in world3/construction/way-in.test.ts.

import { expect, test } from "bun:test";
import type { Point } from "../../game/game";
import {
  BOTTOM_BAR,
  openByQuickRef,
  QUICK_REF_PAGE,
  QUICK_REF_TAB,
} from "./quick-ref-way-in";
import { createFakeGame } from "./testing/fake-game";

const ATTACKS: Point = { x: 0, y: 5 };
const CODEX: Point = { x: 1, y: 10 };
const TAB: Point = { x: 2, y: 20 };
const BUTTON: Point = { x: 3, y: 30 };

/** Each click opens the next one, up to the screen. */
const open = async ({
  answers,
  attacksOpen = false,
}: {
  answers: boolean;
  attacksOpen?: boolean;
}) => {
  const clicks: Point[] = [];
  /** What each click was sent with, besides its point. */
  const clickedWith: unknown[][] = [];
  const waits: number[] = [];
  const logs: string[] = [];
  const has = (point: Point) => clicks.includes(point);
  const { game, calls } = createFakeGame((target) => {
    const image = "image" in target ? target.image : null;
    switch (image) {
      case BOTTOM_BAR.codex.image:
        return attacksOpen && !has(ATTACKS) ? [] : [CODEX];
      case BOTTOM_BAR.attacks.image:
        return [ATTACKS];
      case QUICK_REF_TAB.image:
        return has(CODEX) ? [TAB] : [];
      case QUICK_REF_PAGE.image:
        return has(TAB) ? [TAB] : [];
      default:
        return [];
    }
  });
  let time = 0;
  const done = openByQuickRef(
    {
      game: {
        ...game,
        click: async (point, ...rest) => {
          clicks.push(point);
          clickedWith.push(rest);
        },
      },
      log: (level, msg) => logs.push(`${level}: ${msg}`),
      wait: async (ms) => {
        time += ms;
        waits.push(ms);
      },
      now: () => time,
      closeMessage: async () => {},
      closePanels: async () => {
        clicks.length = 0;
      },
    },
    {
      name: "Alchemy",
      button: BUTTON,
      isOpen: async () => answers && has(BUTTON),
    }
  );
  /** The options of every wait for a Target. */
  const waitedWith = () =>
    calls.flatMap((call) => (call.op === "waitFor" ? [call.options] : []));
  return { done, clicks, clickedWith, logs, waits, waitedWith };
};

test("clicks the button it is given, and is done when the screen is open", async () => {
  const { done, clicks, logs } = await open({ answers: true });
  await done;
  expect(clicks).toEqual([CODEX, TAB, BUTTON]);
  expect(logs).toEqual([]);
});

test("names the screen that did not open", async () => {
  const { done, logs } = await open({ answers: false });
  await expect(done).rejects.toThrow("Alchemy did not open in 3 tries");
  expect(logs).toEqual(
    [1, 2, 3].map(
      (nth) =>
        `warn: try ${nth} of 3: Alchemy did not open from the Quick Ref tab`
    )
  );
});

test("sends plain clicks and gives each 3.5 s to show", async () => {
  const run = await open({ answers: true, attacksOpen: true });
  await run.done;
  expect(run.clicks).toEqual([ATTACKS, CODEX, TAB, BUTTON]);
  // No hold time or other option of its own.
  expect(run.clickedWith).toEqual([[], [], [], []]);
  // CODEX after ATTACKS, the Codex, its Quick Ref tab.
  expect(run.waitedWith()).toEqual([
    { timeoutMs: 3500 },
    { timeoutMs: 3500 },
    { timeoutMs: 3500 },
  ]);
});

test("looks for the screen every 100 ms, for 3.5 s a try", async () => {
  const { done, waits } = await open({ answers: false });
  await expect(done).rejects.toThrow();
  expect(new Set(waits)).toEqual(new Set([100]));
  expect(waits).toHaveLength(3 * 35);
});
