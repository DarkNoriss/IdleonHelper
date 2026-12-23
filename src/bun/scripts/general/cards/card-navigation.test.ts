import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { CARD_CATEGORIES } from "./card-categories";
import { navigateToCategory } from "./card-navigation";

const TOP = { x: 410, y: 173 };
const BOTTOM = { x: 410, y: 491 };
/** The list is held 7 px above the middle of a header. */
const HOLD = 7;
const LOOK_MS = 500;

afterEach(() => {
  setSystemTime();
});

/**
 * The card list as a strip of headers `gap` px apart, with the first at
 * `firstY`; a header shows while it is inside the window. A drag moves the
 * strip with it, down to `minFirstY`, unless `loses` says the game lost it.
 * Each look takes 500 ms on a clock that stands still otherwise.
 */
const cardList = (options: {
  firstY: number;
  gap?: number;
  minFirstY?: number;
  loses?: (drag: number) => boolean;
  onDrag?: () => void;
}) => {
  const { gap = 150, minFirstY = Number.NEGATIVE_INFINITY } = options;
  let { firstY } = options;
  let now = Date.now();
  setSystemTime(now);
  const yOf = (index: number) => firstY + index * gap;
  const fake = createFakeGame(({ image }) => {
    const index = CARD_CATEGORIES.findIndex((c) => c.categoryImage === image);
    const y = yOf(index);
    return y >= 100 && y <= 520 ? [{ x: 300, y }] : [];
  });
  const { drag, look } = fake.game;
  let drags = 0;
  fake.game.look = (async (...args: Parameters<typeof look>) => {
    now += LOOK_MS;
    setSystemTime(now);
    return look(...args);
  }) as typeof look;
  fake.game.drag = async (...args) => {
    await drag(...args);
    drags++;
    if (!options.loses?.(drags)) {
      firstY = Math.max(minFirstY, firstY + args[1].y - args[0].y);
    }
    options.onDrag?.();
  };
  const sent = () =>
    fake.calls.flatMap((call) => (call.op === "drag" ? [call.args] : []));
  return { ...fake, yOf, sent };
};

const go = (
  list: ReturnType<typeof cardList>,
  category: string,
  knownIndex?: number,
  token = createCancellationToken()
) => navigateToCategory(category, list.game, token, knownIndex);

const INSTANT = { instant: true };

describe("navigateToCategory", () => {
  test("the wanted category is the one in view: found in one look and dragged to the top", async () => {
    const list = cardList({ firstY: -60 });

    expect(await go(list, "Easy Resources")).toBe(2);

    expect(list.sent()).toEqual([[{ x: 410, y: 233 }, TOP, INSTANT]]);
    expect(list.ops()).toEqual(["look", "waitFor", "drag", "look"]);
    expect(list.yOf(2)).toBe(TOP.y + HOLD);
  });

  test("the wanted category is the one in view and its drag is lost: sent again", async () => {
    const list = cardList({ firstY: -60, loses: (drag) => drag === 1 });

    await go(list, "Easy Resources");

    expect(list.sent()).toHaveLength(2);
    expect(list.sent()[1]).toEqual(list.sent()[0]!);
    expect(list.yOf(2)).toBe(TOP.y + HOLD);
  });

  test("starts from the earliest category when several are visible", async () => {
    const list = cardList({ firstY: 0 });

    await go(list, "Easy Resources");

    // Yum-Yum Desert (1) to the top, then Easy Resources from below it.
    expect(list.sent()).toEqual([
      [{ x: 410, y: 143 }, TOP, INSTANT],
      [{ x: 410, y: 323 }, TOP, INSTANT],
    ]);
  });

  test("steps down from a known category, dragging each to the top", async () => {
    const list = cardList({ firstY: 200 });

    expect(await go(list, "Easy Resources", 0)).toBe(2);

    expect(list.sent().map((args) => args[1])).toEqual([TOP, TOP, TOP]);
    expect(list.yOf(2)).toBe(TOP.y + HOLD);
  });

  test("steps up toward an earlier category by dragging to the bottom", async () => {
    const list = cardList({ firstY: 30, gap: 150 });

    expect(await go(list, "Blunder Hills", 1)).toBe(0);

    expect(list.sent().map((args) => args[1])).toEqual([BOTTOM, TOP]);
    expect(list.yOf(0)).toBe(TOP.y + HOLD);
  });

  test("a lost step is sent again and the way goes on", async () => {
    const list = cardList({
      firstY: 400,
      gap: 200,
      loses: (drag) => drag === 1,
    });

    await go(list, "Easy Resources", 0);

    expect(list.sent()).toHaveLength(4);
    expect(list.yOf(2)).toBe(TOP.y + HOLD);
  });

  test("on an already known target, does nothing", async () => {
    const list = cardList({ firstY: 0 });

    await go(list, "Easy Resources", 2);

    expect(list.ops()).toEqual([]);
  });

  test("a list at its end cannot move: three drags and no error", async () => {
    const list = cardList({ firstY: -60, minFirstY: -60 });

    expect(await go(list, "Easy Resources")).toBe(2);

    expect(list.sent()).toHaveLength(3);
  });

  test("a list that ends on the way: not dragged again and no error", async () => {
    const list = cardList({ firstY: -60, minFirstY: -80 });

    expect(await go(list, "Easy Resources")).toBe(2);

    expect(list.yOf(2)).toBe(220);
    expect(list.sent()).toHaveLength(1);
  });

  test("gives up when the next category never shows", async () => {
    const list = cardList({ firstY: 300, gap: 1000 });

    await expect(go(list, "Easy Resources", 0)).rejects.toThrow(
      "Failed to find Yum-Yum Desert after scrolling"
    );
  });

  test("a stop while it waits for a drag ends it without another drag", async () => {
    const token = createCancellationToken();
    const list = cardList({
      firstY: -60,
      loses: () => true,
      onDrag: token.cancel,
    });

    await expect(
      go(list, "Easy Resources", undefined, token)
    ).rejects.toBeInstanceOf(OperationCancelledError);
    expect(list.sent()).toHaveLength(1);
  });
});
