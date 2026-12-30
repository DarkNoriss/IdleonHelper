// How the window signs in from what all builds share, with Firebase and the
// main process made up.
import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as React from "react";
import type {
  AwaitingConsent,
  RestoreResult,
  SignInResult,
} from "../../shared/rpc-schema";

type User = { uid: string; email: string; displayName: string } | null;
const userOf = (uid: string) => ({
  uid,
  email: `${uid}@example.com`,
  displayName: uid,
});

const auth: { currentUser: User; authStateReady: () => Promise<void> } = {
  currentUser: null,
  authStateReady: async () => {},
};
let tellUser: (user: User) => void = () => {};
const become = (user: User): void => {
  const isSame = auth.currentUser?.uid === user?.uid;
  auth.currentUser = user;
  if (!isSame) {
    tellUser(user);
  }
};
let onCredential: (uid: string) => Promise<void> = async () => {};
let onFirebaseSignOut: () => void = () => {};
let asked: string[] = [];
let restored: () => Promise<RestoreResult>;
let consented: SignInResult;
let onConsent: () => Promise<void>;
let onCancel: () => void;
let tellConsent: (consent: AwaitingConsent) => void = () => {};
let signedOut: { ok: true } | { ok: false; message: string };

mock.module("../firebase/client", () => ({ auth }));
mock.module("../firebase/cloudsave-subscription", () => ({
  refreshCloudsave: async () => {},
  subscribeToCloudsave: () => () => {},
}));
mock.module("firebase/auth", () => ({
  GoogleAuthProvider: { credential: (idToken: string) => idToken },
  onAuthStateChanged: (_auth: unknown, next: typeof tellUser) => {
    tellUser = next;
    return () => {};
  },
  // The made-up ID token is the account's uid.
  signInWithCredential: async (_auth: unknown, uid: string) => {
    await onCredential(uid);
    become(userOf(uid));
    return { user: userOf(uid) };
  },
  signOut: async () => {
    onFirebaseSignOut();
    become(null);
  },
}));
// Effects run at once: a component is called here, never mounted.
const endings: unknown[] = [];
mock.module("react", () => ({
  ...React,
  useEffect: (effect: () => unknown) => endings.push(effect()),
}));
mock.module("../lib/save-push", () => ({ startSavePush: () => () => {} }));
mock.module("../lib/rpc", () => ({
  onMessage: (_name: string, next: typeof tellConsent) => {
    tellConsent = next;
    return () => {};
  },
  rpc: {
    request: {
      authRestore: () => {
        asked.push("restore");
        return restored();
      },
      authSignIn: async () => {
        asked.push("consent");
        await onConsent();
        return consented;
      },
      authCancel: async () => {
        asked.push("cancel");
        onCancel();
        return { ok: true };
      },
      authSignOut: async () => {
        asked.push("sign out");
        return signedOut;
      },
    },
  },
}));

const kept = new Map<string, string>();
const ownWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: {
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    },
  },
});
afterAll(() => {
  if (ownWindow) {
    Object.defineProperty(globalThis, "window", ownWindow);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

const {
  AuthProvider,
  cancelSignIn,
  followUser,
  restoreSharedSignIn,
  signInWithGoogle,
  signOutFromGoogle,
} = await import("./auth-provider");
const { useConnectionStore } = await import("../store/connection");
const { useRawJsonStore } = await import("../store/raw-json");

const status = () => useConnectionStore.getState().status;
const uid = () => auth.currentUser?.uid ?? null;

/** A start of a window that has this account from before, or none. */
const starts = (user: User): void => {
  auth.currentUser = user;
  followUser();
  tellUser(user);
};

beforeEach(() => {
  kept.clear();
  asked = [];
  onCredential = async () => {};
  onFirebaseSignOut = () => {};
  onCancel = () => {};
  restored = async () => ({ state: "signed-out" });
  consented = { ok: true, idToken: "one", kept: true };
  onConsent = async () => {};
  signedOut = { ok: true };
  useConnectionStore.getState().reset();
  useRawJsonStore.getState().setRawJson("{}");
});

describe("a start of the window", () => {
  test("asks for the shared sign-in by itself", async () => {
    auth.currentUser = null;
    restored = async () => ({ state: "signed-in", idToken: "one" });
    AuthProvider({ children: null });
    await Bun.sleep(0);
    expect(asked).toEqual(["restore"]);
    expect(uid()).toBe("one");
  });

  test("stays signed in when the shared sign-in is lost", async () => {
    starts(null);
    await signInWithGoogle();
    starts(userOf("one"));
    restored = async () => ({ state: "lost" });
    await restoreSharedSignIn();
    expect(uid()).toBe("one");
    expect(status()).toBe("connected");
    expect(useRawJsonStore.getState().rawJson).toBe("{}");
    // It still ends with a sign-out in another build.
    restored = async () => ({ state: "signed-out" });
    await restoreSharedSignIn();
    expect(uid()).toBeNull();
  });

  test("offers the sign-in when the shared one is lost", async () => {
    starts(null);
    restored = async () => ({ state: "lost" });
    await restoreSharedSignIn();
    expect(status()).toBe("idle");
  });

  test("signs in from the shared sign-in, with no consent", async () => {
    starts(null);
    restored = async () => {
      expect(status()).toBe("restoring");
      return { state: "signed-in", idToken: "one" };
    };
    await restoreSharedSignIn();
    expect(uid()).toBe("one");
    expect(status()).toBe("connected");
    expect(asked).toEqual(["restore"]);
  });

  test("offers the sign-in when there is none to share", async () => {
    starts(null);
    await restoreSharedSignIn();
    expect(status()).toBe("idle");
    expect(asked).toEqual(["restore"]);
  });

  test("offers the sign-in and says why when Google cannot be reached", async () => {
    starts(null);
    restored = async () => ({ state: "unknown", message: "away" });
    await restoreSharedSignIn();
    expect(status()).toBe("error");
    expect(useConnectionStore.getState().lastError).toBe("away");
  });

  test("offers the sign-in when the main process does not answer", async () => {
    starts(null);
    restored = () => Promise.reject(new Error("timed out"));
    await restoreSharedSignIn();
    expect(status()).toBe("error");
  });

  test("offers the sign-in when Firebase refuses the token", async () => {
    starts(null);
    restored = async () => ({ state: "signed-in", idToken: "one" });
    onCredential = () => Promise.reject(new Error("refused"));
    await restoreSharedSignIn();
    expect(status()).toBe("error");
  });

  test("signs out a window that another build signed out", async () => {
    starts(null);
    restored = async () => ({ state: "signed-in", idToken: "one" });
    await restoreSharedSignIn();
    restored = async () => ({ state: "signed-out" });
    starts(userOf("one"));
    await restoreSharedSignIn();
    expect(uid()).toBeNull();
    expect(status()).toBe("idle");
    expect(useRawJsonStore.getState().rawJson).toBe("");
  });

  test("leaves a sign-in from before there was a shared one", async () => {
    starts(userOf("one"));
    await restoreSharedSignIn();
    expect(uid()).toBe("one");
    expect(status()).toBe("connected");
  });

  test("stays signed in while Google cannot be reached", async () => {
    starts(null);
    await signInWithGoogle();
    starts(userOf("one"));
    restored = async () => ({ state: "unknown", message: "away" });
    await restoreSharedSignIn();
    expect(uid()).toBe("one");
    expect(status()).toBe("connected");
  });

  test("follows the shared sign-in to another account", async () => {
    starts(userOf("one"));
    restored = async () => ({ state: "signed-in", idToken: "two" });
    await restoreSharedSignIn();
    expect(uid()).toBe("two");
    expect(useRawJsonStore.getState().rawJson).toBe("");
  });

  test("stays signed out when the player signs out meanwhile", async () => {
    starts(userOf("one"));
    restored = async () => ({ state: "signed-in", idToken: "one" });
    onCredential = () => signOutFromGoogle();
    await restoreSharedSignIn();
    expect(uid()).toBeNull();
  });
});

describe("the sign-in button", () => {
  /** A main process that waits on a dead connection. */
  const hangs = () => {
    const answer = Promise.withResolvers<RestoreResult>();
    restored = () => answer.promise;
    return answer;
  };

  test.each<[string, RestoreResult]>([
    ["is away", { state: "unknown", message: "away" }],
    ["has another account", { state: "signed-in", idToken: "two" }],
    ["is signed out", { state: "signed-out" }],
  ])(
    "goes to consent while the start still waits, whose late answer %s",
    async (_name, late) => {
      starts(null);
      const answer = hangs();
      const start = restoreSharedSignIn();
      await Bun.sleep(0);
      expect(status()).toBe("restoring");
      await signInWithGoogle();
      expect(asked).toEqual(["restore", "consent"]);
      answer.resolve(late);
      await start;
      expect(uid()).toBe("one");
      expect(status()).toBe("connected");
      expect(useConnectionStore.getState().lastError).toBeNull();
    }
  );

  /** The main process shows the code; the player answers when told to. */
  const codeIsShown = () => {
    const shown = Promise.withResolvers<void>();
    const answered = Promise.withResolvers<void>();
    onConsent = () => {
      tellConsent({ userCode: "CODE", verificationUrl: "url", expiresAt: 1 });
      shown.resolve();
      return answered.promise;
    };
    return { shown: shown.promise, answer: answered.resolve };
  };
  const code = () => useConnectionStore.getState().userCode;
  /** Firebase waits with this account until told to go on. */
  const firebaseHolds = (held: string) => {
    const reached = Promise.withResolvers<void>();
    const goOn = Promise.withResolvers<void>();
    onCredential = async (next) => {
      if (next === held) {
        reached.resolve();
        await goOn.promise;
      }
    };
    return { reached: reached.promise, goOn: goOn.resolve };
  };

  describe("with the listener of the window", () => {
    beforeEach(async () => {
      auth.currentUser = null;
      restored = async () => ({ state: "never-shared" });
      AuthProvider({ children: null });
      await Bun.sleep(0);
      asked = [];
      useRawJsonStore.getState().setRawJson("{}");
    });

    test("wins over the shared account that Firebase still takes", async () => {
      restored = async () => ({ state: "signed-in", idToken: "two" });
      const firebase = firebaseHolds("two");
      const consent = codeIsShown();
      const start = restoreSharedSignIn();
      await firebase.reached;
      expect(status()).toBe("restoring");
      const press = signInWithGoogle();
      await consent.shown;
      consent.answer();
      await Bun.sleep(5);
      firebase.goOn();
      await Promise.all([start, press]);
      expect(uid()).toBe("one");
      expect(status()).toBe("connected");
      expect(code()).toBeNull();
      // It was the other account's.
      expect(useRawJsonStore.getState().rawJson).toBe("");
      expect(asked).not.toContain("cancel");
    });

    test("keeps its dialog when Firebase takes the shared account meanwhile", async () => {
      restored = async () => ({ state: "signed-in", idToken: "two" });
      const firebase = firebaseHolds("two");
      const consent = codeIsShown();
      const start = restoreSharedSignIn();
      await firebase.reached;
      const press = signInWithGoogle();
      await consent.shown;
      firebase.goOn();
      await start;
      expect(uid()).toBe("two");
      expect(status()).toBe("awaiting-consent");
      expect(code()).toBe("CODE");
      consent.answer();
      await press;
      expect(uid()).toBe("one");
      expect(status()).toBe("connected");
    });

    test.each<[string, RestoreResult]>([
      ["is away", { state: "unknown", message: "away" }],
      ["has another account", { state: "signed-in", idToken: "two" }],
      ["is signed out", { state: "signed-out" }],
    ])(
      "keeps its dialog through a late answer that %s",
      async (_name, late) => {
        const answer = hangs();
        const consent = codeIsShown();
        const start = restoreSharedSignIn();
        await Bun.sleep(0);
        const press = signInWithGoogle();
        await consent.shown;
        answer.resolve(late);
        await start;
        expect(status()).toBe("awaiting-consent");
        expect(code()).toBe("CODE");
        expect(useConnectionStore.getState().lastError).toBeNull();
        consent.answer();
        await press;
        expect(uid()).toBe("one");
      }
    );

    test("is not needed when the shared one comes before the code", async () => {
      restored = async () => ({ state: "signed-in", idToken: "two" });
      const firebase = firebaseHolds("two");
      const aborted = Promise.withResolvers<void>();
      onConsent = () => aborted.promise;
      onCancel = () => {
        // Sent just before the cancel came.
        tellConsent({ userCode: "CODE", verificationUrl: "url", expiresAt: 1 });
        aborted.resolve();
      };
      consented = { ok: false, code: "aborted", message: "sign-in cancelled" };
      const start = restoreSharedSignIn();
      await firebase.reached;
      const press = signInWithGoogle();
      await Bun.sleep(0);
      firebase.goOn();
      await Promise.all([start, press]);
      expect(asked).toEqual(["restore", "consent", "cancel"]);
      expect(uid()).toBe("two");
      expect(status()).toBe("connected");
      expect(code()).toBeNull();
      expect(useConnectionStore.getState().lastError).toBeNull();
    });

    test("leaves no dialog open after a sign-out ended it", async () => {
      onConsent = async () => {
        await signOutFromGoogle();
        // Sent before the main process was told of the sign-out.
        tellConsent({ userCode: "CODE", verificationUrl: "url", expiresAt: 1 });
      };
      consented = { ok: false, code: "aborted", message: "sign-in cancelled" };
      await signInWithGoogle();
      expect(code()).toBeNull();
      expect(status()).toBe("idle");
    });

    test("stays connected when a signed-in window's dialog is closed", async () => {
      starts(userOf("two"));
      await cancelSignIn();
      expect(status()).toBe("connected");
    });
  });

  test("goes to consent on a second press while the first still looks", async () => {
    starts(null);
    const answer = hangs();
    const first = signInWithGoogle();
    await Bun.sleep(0);
    await signInWithGoogle();
    answer.resolve({ state: "signed-out" });
    await first;
    expect(asked).toEqual(["restore", "consent"]);
    expect(uid()).toBe("one");
  });

  test("does not sign in again after a sign-out during the consent", async () => {
    starts(userOf("one"));
    onConsent = () => signOutFromGoogle();
    consented = { ok: false, code: "aborted", message: "sign-in cancelled" };
    await signInWithGoogle();
    expect(uid()).toBeNull();
    expect(status()).toBe("idle");
    expect(useConnectionStore.getState().lastError).toBeNull();
  });

  test("asks for consent when there is no shared sign-in", async () => {
    starts(null);
    await signInWithGoogle();
    expect(asked).toEqual(["restore", "consent"]);
    expect(status()).toBe("connected");
  });

  test("works in a window that lost its own sign-in before a sign-out", async () => {
    kept.set("sign-in-is-shared", "1");
    starts(null);
    await restoreSharedSignIn();
    expect(status()).toBe("idle");
    kept.set("sign-in-is-shared", "1");
    await signInWithGoogle();
    expect(asked).toEqual(["restore", "restore", "consent"]);
    expect(uid()).toBe("one");
  });

  test("takes one that another build made since the start", async () => {
    starts(null);
    restored = async () => ({ state: "signed-in", idToken: "one" });
    await signInWithGoogle();
    expect(asked).toEqual(["restore"]);
    expect(uid()).toBe("one");
  });

  test("asks for consent in a window that is signed in and lost its Save", async () => {
    starts(userOf("one"));
    consented = { ok: true, idToken: "two", kept: true };
    await signInWithGoogle();
    expect(asked).toEqual(["consent"]);
    expect(uid()).toBe("two");
  });

  test("is undone by a sign-out while Firebase takes the consent", async () => {
    starts(userOf("one"));
    onCredential = () => signOutFromGoogle();
    await signInWithGoogle();
    expect(uid()).toBeNull();
    expect(kept.has("sign-in-is-shared")).toBe(false);
  });

  test("is not undone at the next start when nothing could be kept", async () => {
    starts(null);
    consented = { ok: true, idToken: "one", kept: false };
    await signInWithGoogle();
    starts(userOf("one"));
    await restoreSharedSignIn();
    expect(uid()).toBe("one");
  });
});

describe("the sign-out", () => {
  test("is told to the main process", async () => {
    starts(userOf("one"));
    await signOutFromGoogle();
    expect(asked).toEqual(["sign out"]);
    expect(uid()).toBeNull();
  });

  test("keeps the mark until Firebase has signed out", async () => {
    // Else a window closed between the two stays signed in for good.
    starts(null);
    await signInWithGoogle();
    onFirebaseSignOut = () => {
      expect(kept.has("sign-in-is-shared")).toBe(true);
    };
    await signOutFromGoogle();
    expect(kept.has("sign-in-is-shared")).toBe(false);
  });

  test("says when the shared sign-in could not be removed", async () => {
    starts(userOf("one"));
    signedOut = { ok: false, message: "in use" };
    await signOutFromGoogle();
    expect(uid()).toBeNull();
    expect(useConnectionStore.getState().lastError).toBe("in use");
  });
});
