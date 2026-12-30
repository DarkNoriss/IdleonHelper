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
/** What the "save" button of the Raw data page reads, and when that comes. */
let read = Promise.withResolvers<Snapshot>();
let readCompanions = Promise.withResolvers<{ exists: () => boolean }>();
type User = { uid: string; email: string; displayName: string } | null;
let tellUser: (user: User) => void = () => {};
mock.module("./client", () => ({ auth: {}, database: {}, firestore: {} }));
mock.module("../lib/rpc", () => ({
  onMessage: () => () => {},
  rpc: { request: { authSignOut: async () => ({ ok: true }) } },
}));
mock.module("firebase/auth", () => ({
  GoogleAuthProvider: {},
  onAuthStateChanged: (_auth: unknown, next: typeof tellUser) => {
    tellUser = next;
    return () => {};
  },
  signInWithCredential: () => Promise.reject(new Error("not asked for here")),
  signOut: async () => tellUser(null),
}));
mock.module("firebase/firestore", () => ({
  doc: () => ({}),
  getDoc: () => read.promise,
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
  get: () => readCompanions.promise,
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
const { refreshCloudsave, subscribeToCloudsave } =
  await import("./cloudsave-subscription");
const { followUser, signOutFromGoogle } =
  await import("../providers/auth-provider");
const { startSavePush } = await import("../lib/save-push");
const { useConnectionStore } = await import("../store/connection");
const { useRawJsonStore } = await import("../store/raw-json");

const MINUTE = 60_000;
const START = 1_000 * MINUTE;

type From = "cache" | "server";
/** What the server or Firestore's cache has: game data by a number. */
const has = (game: number, from: From): Snapshot => ({
  metadata: { fromCache: from === "cache" },
  exists: () => true,
  data: () => ({ game }),
});
const hasNone = (from: From): Snapshot => ({
  metadata: { fromCache: from === "cache" },
  exists: () => false,
  data: () => undefined,
});
const comes = (game: number, from: From): void => tell(has(game, from));
const comesEmpty = (from: From): void => tell(hasNone(from));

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
  read = Promise.withResolvers();
  readCompanions = Promise.withResolvers();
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

  test("app start with a full disk, and an update", () => {
    startApp(1);
    isDiskFull = true;
    expect(() => comes(2, "server")).toThrow("quota");
    at(1);
    expect(() => comes(3, "server")).toThrow("quota");
    expect(sent).toEqual([
      "game 1 of -1, kept",
      "game 2 of 0, kept",
      "game 2 of 0, live",
      "game 3 of 1, live",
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

    test("a missing document that comes back", () => {
      comesEmpty("server");
      at(2);
      comes(2, "server");
      // As at an app start, on purpose (#808): how old it is, nobody knows.
      expect(sent).toEqual([
        "game 1 of 0, kept",
        "game 2 of 2, kept",
        "game 2 of 2, live",
      ]);
    });

    test("a reconnect with two snapshots at once", () => {
      comes(1, "cache");
      comes(2, "server");
      comes(3, "server");
      expect(sent).toEqual([
        "game 1 of 0, kept",
        "game 1 of 1, kept",
        "game 2 of 1, live",
        "game 3 of 1, live",
      ]);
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

describe("all that Bun is told by the save button of the Raw data page", () => {
  /** Pressed, with the game data read and the companions still on their way. */
  const press = (snapshot: Snapshot): (() => Promise<void>) => {
    const done = refreshCloudsave("somebody");
    read.resolve(snapshot);
    return () => {
      readCompanions.resolve({ exists: () => false });
      return done;
    };
  };

  beforeEach(() => {
    startApp();
    comes(1, "server");
    sent = [];
    at(1);
  });

  test("with nothing else on its way", async () => {
    await press(has(2, "server"))();
    expect(sent).toEqual(["game 2 of 1, live"]);
  });

  test("overtaken by a newer Save", async () => {
    const ends = press(has(1, "server"));
    comes(2, "server");
    at(2);
    await ends();
    expect(sent).toEqual(["game 2 of 1, live"]);
  });

  test("overtaken by a companion update", async () => {
    const ends = press(has(2, "server"));
    tellCompanions({ exists: () => false });
    at(2);
    await ends();
    // Firebase tells of game 2 by itself.
    expect(sent).toEqual(["game 1 of 1, live"]);
  });

  test("while offline, with the server's Save", async () => {
    comes(1, "cache");
    at(2);
    await press(has(2, "server"))();
    expect(sent).toEqual([
      "game 1 of 0, kept",
      "game 1 of 1, kept",
      "game 2 of 2, live",
    ]);
  });

  test("with what Firestore's cache has", async () => {
    await press(has(1, "cache"))();
    expect(sent).toEqual([]);
  });

  test("with a missing document, and a companion update after it", async () => {
    await press(hasNone("server"))();
    at(2);
    tellCompanions({ exists: () => false });
    expect(sent).toEqual(["game 1 of 0, kept"]);
  });

  test("with a read that fails", async () => {
    const done = refreshCloudsave("somebody");
    read.reject(new Error("offline"));
    await expect(done).rejects.toThrow("offline");
    expect(sent).toEqual([]);
  });
});

describe("all that Bun is told as the player signs out", () => {
  const signIn = (uid: string): void =>
    tellUser({ uid, email: `${uid}@example.com`, displayName: uid });

  beforeEach(() => {
    ends.push(
      startSavePush((save) => sent.push(lineOf(save))),
      followUser()
    );
    signIn("one");
    comes(1, "server");
    sent = [];
    at(1);
  });

  test("with a live Save", async () => {
    await signOutFromGoogle();
    expect(sent).toEqual(["game 1 of 0, kept", "none"]);
  });

  test("with a kept Save", async () => {
    comes(1, "cache");
    await signOutFromGoogle();
    expect(sent).toEqual(["game 1 of 0, kept", "game 1 of 1, kept", "none"]);
  });

  test("while the save button of the Raw data page still reads", async () => {
    const done = refreshCloudsave("one");
    read.resolve(has(1, "server"));
    await signOutFromGoogle();
    readCompanions.resolve({ exists: () => false });
    await done;
    expect(sent).toEqual(["game 1 of 0, kept", "none"]);
  });

  test("and in as another while the save button still reads", async () => {
    const done = refreshCloudsave("one");
    read.resolve(has(1, "server"));
    await signOutFromGoogle();
    signIn("two");
    readCompanions.resolve({ exists: () => false });
    await done;
    expect(sent).toEqual(["game 1 of 0, kept", "none"]);
  });

  test("and in as another", async () => {
    comes(1, "cache");
    await signOutFromGoogle();
    at(2);
    signIn("two");
    comes(2, "server");
    // As at an app start: how old it is, nobody knows.
    expect(sent).toEqual([
      "game 1 of 0, kept",
      "game 1 of 1, kept",
      "none",
      "game 2 of 2, kept",
      "game 2 of 2, live",
    ]);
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
