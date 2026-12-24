import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import type { Point } from "../../../game/game";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../../utils/cancellation-token";
import { createFakeGame } from "../../_shared/testing/fake-game";
import { noExit } from "../../define-script";
import script from "./bean-trading-get-tickets";
import { BEAN_TRADING_TICKET_COUNT } from "./farming-constants";

const OK = { x: 380, y: 400 };
const LOOK_MS = 500;

const slotAt = (index: number): Point => ({
  x: 680 + (index % 4) * 72,
  y: 150 + Math.floor(index / 4) * 72,
});

afterEach(() => {
  setSystemTime();
});

/**
 * The open storage beside an inventory of 40 empty slots. `takes` says where
 * the drag with that number puts its ticket: a slot, or null when it is lost.
 * Each look at the slots takes 500 ms on a clock that stands still otherwise.
 */
const run = async (
  takes: (drag: number, target: number) => number | null,
  onDrag: (drag: number) => void = () => {},
  token = createCancellationToken()
) => {
  const filled = new Set<number>();
  let now = Date.now();
  setSystemTime(now);
  const slots = Array.from({ length: 40 }, (_, i) => i);
  const fake = createFakeGame(({ image }) => {
    if (image.endsWith("/storage_empty")) {
      now += LOOK_MS;
      setSystemTime(now);
      return slots.filter((i) => !filled.has(i)).map(slotAt);
    }
    if (image.endsWith("/storage_ok")) {
      return [OK];
    }
    return image.endsWith("_off") || image.endsWith("_small_mode")
      ? []
      : [{ x: 300, y: 300 }];
  });
  const targets: number[] = [];
  const { drag } = fake.game;
  fake.game.drag = async (...args) => {
    await drag(...args);
    const target = slots.findIndex(
      (i) => slotAt(i).x === args[1].x && slotAt(i).y === args[1].y
    );
    targets.push(target);
    const slot = takes(targets.length, target);
    if (slot !== null) {
      filled.add(slot);
    }
    onDrag(targets.length);
  };
  const error = await script
    .run({
      token,
      game: fake.game,
      save: {} as never,
      args: [],
      onExit: noExit,
    })
    .then(
      () => null,
      (e: unknown) => e
    );
  return { error, targets, filled, ops: fake.ops() };
};

const count = BEAN_TRADING_TICKET_COUNT;

describe("Bean Trading - Get Tickets", () => {
  test("every ticket lands: one drag each, each on a slot of its own", async () => {
    const { error, targets, filled } = await run((_, target) => target);

    expect(error).toBeNull();
    expect(targets).toEqual(Array.from({ length: count }, (_, i) => i));
    expect(filled.size).toBe(count);
  });

  test("a lost drag is sent again to the same slot, and no ticket is missing", async () => {
    const { targets, filled } = await run((drag, target) =>
      drag === 2 ? null : target
    );

    expect(targets.slice(0, 4)).toEqual([0, 1, 1, 2]);
    expect(targets).toHaveLength(count + 1);
    expect(filled.size).toBe(count);
  });

  test("a ticket on another slot counts and is not sent again", async () => {
    const { targets, filled } = await run((drag, target) =>
      drag === 1 ? 5 : target
    );

    expect(targets.slice(0, 7)).toEqual([0, 0, 1, 2, 3, 4, 6]);
    expect(targets).toHaveLength(count);
    expect(filled.size).toBe(count);
  });

  test("no ticket arrives in three drags: it stops and closes the storage", async () => {
    const { error, targets, ops } = await run((drag, target) =>
      drag > 2 ? null : target
    );

    expect(error).toBeNull();
    expect(targets).toEqual([0, 1, 2, 2, 2]);
    expect(ops.at(-1)).toBe("key");
  });

  test("a stop while it waits for a ticket ends the Run without another drag", async () => {
    const token = createCancellationToken();
    const { error, targets } = await run(() => null, token.cancel, token);

    expect(error).toBeInstanceOf(OperationCancelledError);
    expect(targets).toEqual([0]);
  });
});
