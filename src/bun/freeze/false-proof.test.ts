// When a proof is logged as false (#482), on the fake clock (ADR 0043).

import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { StillPicture } from "../game/game-control";
import { clearLogs, getLogs } from "../utils/logger";
import { createFalseProofs } from "./false-proof";
import { MOVES_WITHIN_MS } from "./timing";

const picture = (frame: string, id = 7): StillPicture => ({
  frame,
  since: 1,
  process: { id, startedAt: 1 },
});
const PROVEN = picture("proof");

beforeEach(() => {
  jest.useFakeTimers({ now: 1_700_000_000_000 });
  clearLogs();
});
afterEach(() => {
  jest.useRealTimers();
});

/** How often a false proof is logged when `seen` is followed by `next`. */
const logged = async (seen: StillPicture, next: StillPicture) => {
  const proofs = createFalseProofs({ stillPicture: async () => next });
  for (const _ of [1, 2]) {
    const looking = proofs.changed(PROVEN, seen);
    jest.advanceTimersByTime(MOVES_WITHIN_MS);
    await looking;
  }
  return getLogs().filter(({ message }) => message.includes("FALSE PROOF"))
    .length;
};

test("two more pictures of the same start of the game: once for one proof", async () => {
  expect(await logged(picture("a"), picture("b"))).toBe(1);
});

test("one changed Frame is no movement: the window may have been resized", async () => {
  expect(await logged(picture("a"), picture("a"))).toBe(0);
});

test("another start of the game says nothing about the proof", async () => {
  expect(await logged(picture("a", 8), picture("b", 8))).toBe(0);
  expect(await logged(picture("a"), picture("b", 8))).toBe(0);
});
