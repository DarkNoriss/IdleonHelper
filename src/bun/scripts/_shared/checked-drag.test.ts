import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../../utils/cancellation-token";
import { checkedDrag, type DragOutcome } from "./checked-drag";
import { createFakeGame } from "./testing/fake-game";

const FROM = { x: 10, y: 20 };
const TO = { x: 30, y: 40 };
const READ_MS = 500;

afterEach(() => {
  setSystemTime();
});

/**
 * A drag whose reads each take 500 ms on a stood-still clock, so one drag
 * gets four of them; `seen` says what the read with that number shows, with
 * the number of drags sent so far.
 */
const run = async (
  seen: (reads: number, sends: number) => DragOutcome,
  onRead: () => void = () => {},
  token = createCancellationToken(),
  maxSends?: number
) => {
  const fake = createFakeGame();
  const sends = () => fake.ops().filter((op) => op === "drag").length;
  let now = Date.now();
  let reads = 0;
  setSystemTime(now);
  const result = checkedDrag(fake.game, token, {
    from: FROM,
    to: TO,
    options: { instant: true },
    read: async () => {
      now += READ_MS;
      setSystemTime(now);
      reads++;
      onRead();
      return seen(reads, sends());
    },
    judge: (outcome) => outcome,
    maxSends,
  });
  const settled = await result.catch((error: unknown) => error);
  return { settled, calls: fake.calls, reads };
};

const DRAG = { op: "drag" as const, args: [FROM, TO, { instant: true }] };

describe("checkedDrag", () => {
  test("landed at once: one drag, one read", async () => {
    const { settled, calls, reads } = await run(() => "landed");

    expect(settled).toEqual({ outcome: "landed", sends: 1, read: "landed" });
    expect(calls).toEqual([DRAG]);
    expect(reads).toBe(1);
  });

  test("shown late but inside the time: not sent again", async () => {
    const { settled, calls } = await run((reads) =>
      reads < 4 ? "unchanged" : "landed"
    );

    expect(settled).toMatchObject({ outcome: "landed", sends: 1 });
    expect(calls).toEqual([DRAG]);
  });

  test("lost once: the same drag is sent again and lands", async () => {
    const { settled, calls, reads } = await run((_, sends) =>
      sends === 1 ? "unchanged" : "landed"
    );

    expect(settled).toMatchObject({ outcome: "landed", sends: 2 });
    expect(calls).toEqual([DRAG, DRAG]);
    expect(reads).toBe(5);
  });

  test("lost every time: stops at the limit and says so", async () => {
    const { settled, calls } = await run(() => "unchanged");

    expect(settled).toMatchObject({ outcome: "unchanged", sends: 3 });
    expect(calls).toEqual([DRAG, DRAG, DRAG]);
  });

  test("the caller sets the limit", async () => {
    const { settled } = await run(() => "unchanged", undefined, undefined, 1);

    expect(settled).toMatchObject({ outcome: "unchanged", sends: 1 });
  });

  test("ended elsewhere: goes back to the caller, never sent again", async () => {
    const { settled, calls } = await run(() => "other");

    expect(settled).toMatchObject({ outcome: "other", sends: 1 });
    expect(calls).toEqual([DRAG]);
  });

  test("seen in motion on its way: read on until it landed", async () => {
    const { settled } = await run((reads) => (reads < 3 ? "other" : "landed"));

    expect(settled).toMatchObject({ outcome: "landed", sends: 1 });
  });

  test("a stop during the wait ends it: no more reads and no more drags", async () => {
    const token = createCancellationToken();
    const { settled, calls, reads } = await run(
      () => "unchanged",
      token.cancel,
      token
    );

    expect(settled).toBeInstanceOf(OperationCancelledError);
    expect(calls).toEqual([DRAG]);
    expect(reads).toBe(1);
  });
});
