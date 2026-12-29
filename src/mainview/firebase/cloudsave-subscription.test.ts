// What the main process is told of a Save and of whether it is kept from
// before (#733): never an old Save as the server's, not even for a moment.
import { beforeEach, expect, mock, test } from "bun:test";
import { createSavePush, type SavePushed } from "@/lib/save-push";
import { isSaveKept, useConnectionStore } from "@/store/connection";
import { useRawJsonStore } from "@/store/raw-json";

type Snapshot = {
  metadata: { fromCache: boolean };
  exists: () => boolean;
  data: () => Record<string, unknown>;
};
let tell: (snapshot: Snapshot) => void = () => {};

mock.module("./client", () => ({ firestore: {}, database: {} }));
mock.module("firebase/firestore", () => ({
  doc: () => ({}),
  getDoc: () => Promise.reject(new Error("not asked")),
  onSnapshot: (_ref: unknown, _options: unknown, next: typeof tell) => {
    tell = next;
    return () => {};
  },
}));
mock.module("firebase/database", () => ({
  ref: () => ({}),
  get: () => Promise.reject(new Error("not asked")),
  off: () => {},
  onValue: () => () => {},
}));
const { subscribeToCloudsave } = await import("./cloudsave-subscription");

const snapshot = (n: number, fromCache: boolean) =>
  tell({
    metadata: { fromCache },
    exists: () => true,
    data: () => ({ n, lastUpdated: n }),
  });

/** What was sent, as the Save's number and whether it was kept. */
const sent: [number, boolean][] = [];
const push = createSavePush(({ json, fromCache }: SavePushed) => {
  if (json !== null) {
    sent.push([JSON.parse(json).data.n, fromCache]);
  }
});
const update = () =>
  push(
    useRawJsonStore.getState().rawJson,
    isSaveKept(useConnectionStore.getState())
  );
useRawJsonStore.subscribe(update);
useConnectionStore.subscribe(update);

beforeEach(() => {
  useConnectionStore.getState().reset();
  useRawJsonStore.getState().clearRawJson();
  sent.length = 0;
  subscribeToCloudsave("somebody");
});

test("a kept Save is never told as the server's when the server's comes", () => {
  snapshot(1, true);
  expect(sent).toEqual([[1, true]]);
  snapshot(2, false);
  expect(sent.filter(([, isKept]) => !isKept)).toEqual([[2, false]]);
  expect(sent.at(-1)).toEqual([2, false]);
});

test("one kept over an app start is kept until the server's is there", () => {
  useRawJsonStore
    .getState()
    .setRawJson(JSON.stringify({ data: { n: 1 }, lastUpdated: 1 }));
  snapshot(2, false);
  expect(sent.filter(([, isKept]) => !isKept)).toEqual([[2, false]]);
});

test("without a connection the Save is kept again", () => {
  snapshot(1, false);
  snapshot(1, true);
  expect(sent.at(-1)).toEqual([1, true]);
});
