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

const CODEX: Point = { x: 1, y: 10 };
const TAB: Point = { x: 2, y: 20 };
const BUTTON: Point = { x: 3, y: 30 };

/** Each click opens the next one, up to the screen. */
const open = async ({ answers }: { answers: boolean }) => {
  const clicks: Point[] = [];
  const logs: string[] = [];
  const has = (point: Point) => clicks.includes(point);
  const { game } = createFakeGame((target) => {
    const image = "image" in target ? target.image : null;
    switch (image) {
      case BOTTOM_BAR.codex.image:
        return [CODEX];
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
        click: async (point) => {
          clicks.push(point);
        },
      },
      log: (level, msg) => logs.push(`${level}: ${msg}`),
      wait: async (ms) => {
        time += ms;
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
  return { done, clicks, logs };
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
