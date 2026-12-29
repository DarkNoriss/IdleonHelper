// What Bun is told of the Saves of Firebase, whole and in order (#805): the
// real stores, push and Save holder, with only Firebase itself made up.
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  setSystemTime,
  test,
} from "bun:test";
import { createSaveHolder } from "../../bun/save/save-holder";
import { createSaveAge } from "../../bun/scripts/_shared/save-age";
import { createCancellationToken } from "../../bun/utils/cancellation-token";
import type { SaveChanged } from "../../shared/rpc-schema";

type Snapshot = {
  metadata: { fromCache: boolean };
  exists: () => boolean;
  data: () => unknown;
};

let tell: (snapshot: Snapshot) => void = () => {};
let tellCompanions: (snapshot: { exists: () => boolean }) => void = () => {};
mock.module("./client", () => ({ database: {}, firestore: {} }));
mock.module("firebase/firestore", () => ({
  doc: () => ({}),
  getDoc: () => Promise.reject(new Error("not asked for here")),
  onSnapshot: (
    _ref: unknown,
    _options: unknown,
    next: (snapshot: Snapshot) => void
  ) => {
    tell = next;
    return () => {};
  },
}));
mock.module("firebase/database", () => ({
  get: () => Promise.reject(new Error("not asked for here")),
  off: () => {},
  onValue: (_ref: unknown, next: typeof tellCompanions) => {
    tellCompanions = next;
    return () => {};
  },
  ref: () => ({}),
}));

// The stores look for `window.localStorage` once, as they load.
let isDiskFull = false;
const ownWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: {
    localStorage: {
      getItem: () => null,
      setItem: () => {
        if (isDiskFull) {
          throw new Error("the quota has been exceeded");
        }
      },
      removeItem: () => {},
    },
  },
});
const { subscribeToCloudsave } = await import("./cloudsave-subscription");
const { startSavePush } = await import("../lib/save-push");
const { useConnectionStore } = await import("../store/connection");
const { useRawJsonStore } = await import("../store/raw-json");

const MINUTE = 60_000;
const START = 1_000 * MINUTE;

/** What the server or Firestore's cache has: game data by a number. */
const comes = (game: number, from: "cache" | "server"): void =>
  tell({
    metadata: { fromCache: from === "cache" },
    exists: () => true,
    data: () => ({ game }),
  });
const comesEmpty = (from: "cache" | "server"): void =>
  tell({
    metadata: { fromCache: from === "cache" },
    exists: () => false,
    data: () => undefined,
  });

/** Minutes after the start. */
const at = (minute: number): void => {
  setSystemTime(new Date(START + minute * MINUTE));
};

const gameOf = (json: string): number =>
  (JSON.parse(json) as { data: { game: number } }).data.game;

/** Each message as the game data and the minute its envelope was built in. */
const lineOf = ({ json, fromCache }: SaveChanged): string => {
  if (json === null) {
    return "none";
  }
  const { lastUpdated } = JSON.parse(json) as { lastUpdated: number };
  const minute = (lastUpdated - START) / MINUTE;
  return `game ${gameOf(json)} of ${minute}, ${fromCache ? "kept" : "live"}`;
};

let sent: string[] = [];
let ends: (() => void)[] = [];

/** @param kept - The Save the view kept from the last app start. */
const startApp = (
  kept: number | null = null,
  send: (save: SaveChanged) => void = () => {}
): void => {
  if (kept !== null) {
    const envelope = { data: { game: kept }, lastUpdated: START - MINUTE };
    useRawJsonStore.getState().setRawJson(JSON.stringify(envelope));
  }
  ends.push(
    startSavePush((save) => {
      sent.push(lineOf(save));
      send(save);
    }),
    subscribeToCloudsave("somebody")
  );
};

beforeEach(() => {
  at(0);
  sent = [];
  isDiskFull = false;
  useConnectionStore.getState().reset();
  useRawJsonStore.getState().clearRawJson();
});

afterEach(() => {
  for (const end of ends) {
    end();
  }
  ends = [];
  setSystemTime();
});

afterAll(() => {
  if (ownWindow) {
    Object.defineProperty(globalThis, "window", ownWindow);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

describe("all that Bun is told", () => {
  test("app start, the kept Save and then the server's", () => {
    startApp(1);
    comes(2, "server");
    // As kept first: how old the server's first one is, nobody knows.
    expect(sent).toEqual([
      "game 1 of -1, kept",
      "game 2 of 0, kept",
      "game 2 of 0, live",
    ]);
  });

  test("app start, Firestore's cache and then the server's", () => {
    startApp(1);
    comes(2, "cache");
    at(1);
    comes(3, "server");
    expect(sent).toEqual([
      "game 1 of -1, kept",
      "game 2 of 0, kept",
      "game 3 of 1, live",
    ]);
  });

  test("app start with nothing kept", () => {
    startApp();
    comes(1, "server");
    expect(sent).toEqual(["game 1 of 0, kept", "game 1 of 0, live"]);
  });

  test("app start offline, with nothing in Firestore's cache", () => {
    startApp(1);
    comesEmpty("cache");
    at(1);
    comes(2, "server");
    expect(sent).toEqual([
      "game 1 of -1, kept",
      "game 2 of 1, kept",
      "game 2 of 1, live",
    ]);
  });

  describe("after a live Save", () => {
    beforeEach(() => {
      startApp();
      comes(1, "server");
      sent = [];
      at(1);
    });

    test("an update", () => {
      comes(2, "server");
      expect(sent).toEqual(["game 2 of 1, live"]);
    });

    test("a reconnect with newer data", () => {
      comes(1, "cache");
      at(2);
      comes(2, "server");
      at(3);
      comes(3, "server");
      expect(sent).toEqual([
        "game 1 of 0, kept",
        "game 1 of 1, kept",
        "game 2 of 2, live",
        "game 3 of 3, live",
      ]);
    });

    test("a reconnect with the same data", () => {
      comes(1, "cache");
      at(2);
      comes(1, "server");
      expect(sent).toEqual([
        "game 1 of 0, kept",
        "game 1 of 1, kept",
        "game 1 of 2, live",
      ]);
    });

    test("a companion update while offline, and the reconnect", () => {
      comes(1, "cache");
      at(2);
      tellCompanions({ exists: () => false });
      at(3);
      comes(2, "server");
      expect(sent).toEqual([
        "game 1 of 0, kept",
        "game 1 of 1, kept",
        "game 1 of 2, kept",
        "game 2 of 3, live",
      ]);
    });

    test("offline for good", () => {
      comes(1, "cache");
      expect(sent).toEqual(["game 1 of 0, kept", "game 1 of 1, kept"]);
    });

    test("a missing document", () => {
      comesEmpty("server");
      expect(sent).toEqual(["game 1 of 0, kept"]);
    });

    test("a missing document on a reconnect", () => {
      comes(1, "cache");
      at(2);
      comesEmpty("server");
      expect(sent).toEqual(["game 1 of 0, kept", "game 1 of 1, kept"]);
      expect(useConnectionStore.getState().isStale).toBe(false);
    });

    test("a reconnect whose Save is stored, and then the disk throws", () => {
      comes(1, "cache");
      at(2);
      isDiskFull = true;
      expect(() => comes(2, "server")).toThrow("quota");
      expect(sent).toEqual([
        "game 1 of 0, kept",
        "game 1 of 1, kept",
        "game 2 of 2, live",
      ]);
    });

    test("a reconnect whose Save does not read, and the one after it", () => {
      comes(1, "cache");
      at(2);
      expect(() =>
        tell({
          metadata: { fromCache: false },
          exists: () => true,
          data: () => {
            throw new Error("does not read");
          },
        })
      ).toThrow("does not read");
      // Still the old one, so still kept.
      expect(sent).toEqual(["game 1 of 0, kept", "game 1 of 1, kept"]);
      at(3);
      comes(2, "server");
      expect(sent).toEqual([
        "game 1 of 0, kept",
        "game 1 of 1, kept",
        "game 2 of 3, live",
      ]);
    });
  });
});

test("on a reconnect the holder tells everybody once of the live Save, with its age", async () => {
  const holder = createSaveHolder();
  startApp(null, ({ json, fromCache }) => holder.put(json, { fromCache }));
  comes(1, "server");
  at(5);
  comes(2, "server");

  const ageOf = createSaveAge();
  ageOf(holder.latest()!);
  const told: string[] = [];
  const tells =
    (who: string) =>
    (save: NonNullable<ReturnType<typeof holder.latest>>): void => {
      const { game } = save.save.data as unknown as { game: number };
      const age = (ageOf(save) - START) / MINUTE;
      const mark = save.fromCache ? "kept" : "live";
      told.push(`${who}: game ${game}, new at ${age}, ${mark}`);
    };
  holder.onSave(tells("onSave"));
  holder.onLive(tells("onLive"));

  at(6);
  comes(2, "cache");
  // Its text is new, so also who shows a Save as live hears that it is not.
  expect(told).toEqual(["onSave: game 2, new at 5, kept"]);

  const waiting = holder
    .waitForNewer(holder.latest()!.receivedAt, {
      timeoutMs: 1000,
      token: createCancellationToken(),
    })
    .then((save) => save && tells("waiter")(save));
  at(10);
  comes(3, "server");
  await waiting;
  expect(told.slice(1)).toEqual([
    "onSave: game 3, new at 10, live",
    "onLive: game 3, new at 10, live",
    "waiter: game 3, new at 10, live",
  ]);
  expect(holder.latest()).toMatchObject({
    receivedAt: START + 10 * MINUTE,
    fromCache: false,
  });
});
