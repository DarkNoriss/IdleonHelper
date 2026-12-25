import { describe, expect, test } from "bun:test";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../utils/cancellation-token";
import { createSaveHolder } from "./save-holder";

const envelope = (lastUpdated: number, sushi = "[[1]]") =>
  JSON.stringify({ data: { Sushi: sushi }, companion: null, lastUpdated });

const clock = (start = 1000) => {
  let now = start;
  return { now: () => now, set: (t: number) => (now = t) };
};

describe("save holder", () => {
  test("is empty until the view sends a Save", () => {
    expect(createSaveHolder().latest()).toBeNull();
  });

  test("keeps the latest Save with its freshness", () => {
    const time = clock(5000);
    const holder = createSaveHolder({ now: time.now });

    expect(holder.text()).toBeNull();
    holder.put(envelope(4000), { fromCache: true });

    expect(holder.text()).toBe(envelope(4000));
    expect(holder.latest()).toEqual({
      save: { data: { Sushi: "[[1]]" }, companion: null, lastUpdated: 4000 },
      lastUpdated: 4000,
      receivedAt: 5000,
      fromCache: true,
    });
  });

  test("tells of every new Save, and not of a cleared one", () => {
    const holder = createSaveHolder();
    const seen: (number | null)[] = [];
    holder.onSave(({ lastUpdated }) => seen.push(lastUpdated));
    holder.put(envelope(1), { fromCache: true });
    holder.put(null, { fromCache: false });
    holder.put(envelope(2), { fromCache: false });
    expect(seen).toEqual([1, 2]);
  });

  test("a cleared Save empties the holder", () => {
    const holder = createSaveHolder();
    holder.put(envelope(1), { fromCache: false });

    holder.put(null, { fromCache: false });

    expect(holder.latest()).toBeNull();
  });

  test("a Save that is not JSON is refused and the last one kept", () => {
    const holder = createSaveHolder();
    holder.put(envelope(1), { fromCache: false });

    expect(() => holder.put("{not json", { fromCache: false })).toThrow();
    expect(holder.latest()?.lastUpdated).toBe(1);
  });

  test("the same Save again only updates fromCache, not receivedAt", () => {
    const time = clock(100);
    const holder = createSaveHolder({ now: time.now });
    holder.put(envelope(1), { fromCache: true });

    time.set(200);
    holder.put(envelope(1), { fromCache: false });

    expect(holder.latest()).toMatchObject({
      receivedAt: 100,
      fromCache: false,
    });
  });

  test("a wait answers at once with a Save already newer", async () => {
    const time = clock(100);
    const holder = createSaveHolder({ now: time.now });
    holder.put(envelope(1), { fromCache: false });

    const save = await holder.waitForNewer(50, {
      timeoutMs: 1000,
      token: createCancellationToken(),
    });

    expect(save?.receivedAt).toBe(100);
  });

  test("a wait resolves when a newer Save arrives", async () => {
    const time = clock(100);
    const holder = createSaveHolder({ now: time.now });
    holder.put(envelope(1), { fromCache: false });

    const waiting = holder.waitForNewer(100, {
      timeoutMs: 5000,
      token: createCancellationToken(),
    });
    time.set(300);
    holder.put(envelope(2), { fromCache: false });

    expect((await waiting)?.lastUpdated).toBe(2);
  });

  test("a wait with no newer Save gives null after its timeout", async () => {
    const holder = createSaveHolder();

    const save = await holder.waitForNewer(0, {
      timeoutMs: 20,
      token: createCancellationToken(),
    });

    expect(save).toBeNull();
  });

  test("cancelling the Run's token ends a wait with a cancellation", async () => {
    const holder = createSaveHolder();
    const token = createCancellationToken();

    const waiting = holder.waitForNewer(0, { timeoutMs: 60_000, token });
    token.cancel();

    expect(waiting).rejects.toBeInstanceOf(OperationCancelledError);
  });
});
