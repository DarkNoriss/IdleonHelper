// The sign-in all builds share, by the calls of the view: the real file in a
// folder of the test, with Google and DPAPI made up.
import { afterAll, beforeEach, describe, expect, it, mock } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { logMessage } from "../utils/logger";
import { fakeSecretBox } from "./fake-secret-box";
import { createSignInFile } from "./sign-in-file";
import { createSignOutMark } from "./sign-out-mark";

class FakeDeviceFlowError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

const root = mkdtempSync(path.join(tmpdir(), "shared-sign-in-"));
const file = path.join(root, "home", "sign-in.dat");
const markFile = path.join(root, "data", "sign-out-pending.json");
let onWrite: () => Promise<void> = async () => {};
let onRename: () => Promise<void> = async () => {};
let onRenamed: () => void = () => {};
/** Another program holds the file. */
let isHeld = false;
const signInFile = createSignInFile({
  fileOf: () => file,
  box: fakeSecretBox(1),
  disk: {
    readFile,
    writeFile: async (...args) => {
      await writeFile(...args);
      await onWrite();
    },
    rename: async (from, to) => {
      await onRename();
      await rename(from, to);
      onRenamed();
    },
    unlink: async (from) => {
      if (isHeld) {
        throw Object.assign(new Error(from), { code: "EBUSY" });
      }
      await unlink(from);
    },
  },
});

let consents = 0;
let granted: { id_token: string; refresh_token?: string };
let onDeviceCode: () => void = () => {};
let sent = 0;
let onPoll: () => void = () => {};
let mark = createSignOutMark(() => markFile);
let refresh: (refreshToken: string) => Promise<string>;
const logged: string[] = [];
const log = (...args: unknown[]) => logged.push(logMessage(args));

mock.module("./app-sign-in-file", () => ({ appSignInFile: signInFile }));
mock.module("./app-sign-out-mark", () => ({
  // A new one each time knows only what is on disk, as after a restart.
  appSignOutMark: {
    read: () => mark.read(),
    write: (...args: Parameters<typeof mark.write>) => mark.write(...args),
    clear: () => mark.clear(),
  },
}));
mock.module("../main-window", () => ({
  getViewRpc: () => ({ send: { authAwaitingConsent: () => sent++ } }),
}));
mock.module("./google-device-flow", () => ({
  DeviceFlowError: FakeDeviceFlowError,
  requestDeviceCode: async () => {
    consents++;
    onDeviceCode();
    return {
      device_code: "device",
      user_code: "USER-CODE",
      verification_url: "https://www.google.com/device",
      expires_in: 1800,
      interval: 5,
    };
  },
  pollForToken: async () => {
    onPoll();
    return granted;
  },
  refreshIdToken: ({ refreshToken }: { refreshToken: string }) =>
    refresh(refreshToken),
}));
mock.module("../utils/index", () => ({
  logger: { log, warn: log, error: log },
}));

const { cancelSignIn, restoreSignIn, signIn, signOut } =
  await import("./auth-rpc");

const revoked = () => new FakeDeviceFlowError("invalid_grant", "revoked");

beforeEach(() => {
  rmSync(path.join(root, "data"), { recursive: true, force: true });
  rmSync(path.dirname(file), { recursive: true, force: true });
  // As after a sign-out.
  mkdirSync(path.dirname(file));
  mark = createSignOutMark(() => markFile);
  isHeld = false;
  sent = 0;
  onDeviceCode = () => {};
  consents = 0;
  logged.length = 0;
  granted = { id_token: "id-1", refresh_token: "refresh-1" };
  onPoll = () => {};
  onWrite = async () => {};
  onRename = async () => {};
  onRenamed = () => {};
  refresh = async (token) => `id of ${token}`;
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("a start of a build", () => {
  it("is signed in with no consent after a sign-in in another build", async () => {
    expect(await signIn()).toEqual({ ok: true, idToken: "id-1", kept: true });
    consents = 0;
    expect(await restoreSignIn()).toEqual({
      state: "signed-in",
      idToken: "id of refresh-1",
    });
    expect(consents).toBe(0);
  });

  it("is signed out with no file, and asks Google nothing", async () => {
    refresh = () => Promise.reject(new Error("not asked for here"));
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
  });

  it("warns of nothing on a PC that never had a shared sign-in", async () => {
    rmSync(path.dirname(file), { recursive: true });
    expect(await restoreSignIn()).toEqual({ state: "never-shared" });
    expect(logged).toEqual([]);
  });

  it("does not call a token that Google revoked a sign-out, at any start", async () => {
    await signInFile.keep("refresh-1");
    let asked = 0;
    refresh = () => {
      asked++;
      return Promise.reject(revoked());
    };
    expect(await restoreSignIn()).toEqual({ state: "lost" });
    expect(asked).toBe(1);
    // The next build to start must not find the file gone.
    expect(await restoreSignIn()).toEqual({ state: "lost" });
  });

  it("does not call a file it cannot open a sign-out", async () => {
    writeFileSync(file, "of another user");
    expect(await restoreSignIn()).toEqual({ state: "lost" });
    expect(existsSync(file)).toBe(true);
    await signIn();
    expect(await restoreSignIn()).toMatchObject({ state: "signed-in" });
  });

  it("takes away what a build that died left half written", async () => {
    const left = `${file}.old.tmp`;
    writeFileSync(left, "sealed");
    const hourAgo = Date.now() / 1000 - 3600;
    utimesSync(left, hourAgo, hourAgo);
    await restoreSignIn();
    expect(existsSync(left)).toBe(false);
  });

  it("goes on with the token another build put in a revoked one's place", async () => {
    await signInFile.keep("refresh-1");
    refresh = async (token) => {
      if (token === "refresh-1") {
        await signInFile.keep("refresh-2");
        throw revoked();
      }
      return `id of ${token}`;
    };
    expect(await restoreSignIn()).toMatchObject({ idToken: "id of refresh-2" });
  });

  it("is lost when that one is revoked too", async () => {
    await signInFile.keep("refresh-1");
    refresh = async (token) => {
      if (token === "refresh-1") {
        await signInFile.keep("refresh-2");
      }
      throw revoked();
    };
    expect(await restoreSignIn()).toEqual({ state: "lost" });
  });

  it("keeps the file when Google cannot be reached", async () => {
    await signInFile.keep("refresh-1");
    refresh = () => Promise.reject(new FakeDeviceFlowError("network", "away"));
    expect(await restoreSignIn()).toMatchObject({ state: "unknown" });
    expect(existsSync(file)).toBe(true);
  });

  it("is not signed in by an answer from before a sign-out", async () => {
    await signInFile.keep("refresh-1");
    refresh = async () => {
      await signOut();
      return "id-late";
    };
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
  });
});

describe("a sign-out", () => {
  it("removes the file, for every build", async () => {
    await signIn();
    expect(await signOut()).toEqual({ ok: true });
    expect(existsSync(file)).toBe(false);
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
  });

  it("is seen by every build with the folder of the file gone", async () => {
    rmSync(path.dirname(file), { recursive: true });
    expect(await signOut()).toEqual({ ok: true });
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
  });

  describe("while another program holds the file", () => {
    beforeEach(async () => {
      await signIn();
      isHeld = true;
      expect(await signOut()).toMatchObject({ ok: false });
      expect(existsSync(file)).toBe(true);
    });
    const restarts = () => {
      mark = createSignOutMark(() => markFile);
    };

    it("logs no path", () => {
      expect(logged.join("\n")).toContain("EBUSY");
      expect(logged.join("\n")).not.toContain(path.basename(root));
    });

    it("goes on until the file is gone, with no word of the view", async () => {
      isHeld = false;
      for (let waited = 0; existsSync(file) && waited < 5000; waited += 50) {
        await Bun.sleep(50);
      }
      expect(existsSync(file)).toBe(false);
    });

    it("signs nobody in at the next start, held or not", async () => {
      restarts();
      expect(await restoreSignIn()).toEqual({ state: "signed-out" });
      isHeld = false;
      restarts();
      expect(await restoreSignIn()).toEqual({ state: "signed-out" });
      expect(existsSync(file)).toBe(false);
      expect(existsSync(markFile)).toBe(false);
    });

    it("takes no sign-in away that another build made since", async () => {
      await Bun.sleep(20);
      await signInFile.keep("refresh-2");
      isHeld = false;
      restarts();
      expect(await restoreSignIn()).toMatchObject({
        idToken: "id of refresh-2",
      });
      expect(existsSync(markFile)).toBe(false);
    });

    it("ends with the next sign-in here", async () => {
      await Bun.sleep(20);
      expect(await signIn()).toMatchObject({ ok: true, kept: true });
      expect(existsSync(markFile)).toBe(false);
      isHeld = false;
      restarts();
      expect(await restoreSignIn()).toMatchObject({ state: "signed-in" });
    });
  });

  it("ends a sign-in that waits for consent", async () => {
    let out: Promise<unknown> = Promise.resolve();
    onPoll = () => {
      out = signOut();
    };
    expect(await signIn()).toMatchObject({ ok: false, code: "aborted" });
    await out;
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
  });

  it.each(["before", "during", "after"])(
    "leaves no file of a sign-in that is being kept, %s the rename",
    async (when) => {
      let out: Promise<unknown> = Promise.resolve();
      const signOutNow = () => {
        out = signOut();
      };
      const signOutAndGoOn = async () => {
        signOutNow();
        // Time for a sign-out that does not wait.
        await Bun.sleep(50);
      };
      if (when === "before") {
        onWrite = signOutAndGoOn;
      } else if (when === "during") {
        onRename = signOutAndGoOn;
      } else {
        onRenamed = signOutNow;
      }
      expect(await signIn()).toMatchObject({ ok: false, code: "aborted" });
      expect(await out).toEqual({ ok: true });
      expect(await restoreSignIn()).toEqual({ state: "signed-out" });
    }
  );
});

describe("a sign-in", () => {
  it("stands for this build when nothing could be kept", async () => {
    // One without a refresh token must not leave the last account's behind.
    await signInFile.keep("refresh-of-another-account");
    granted = { id_token: "id-1" };
    expect(await signIn()).toEqual({ ok: true, idToken: "id-1", kept: false });
    // The other builds are not signed out by it.
    expect(await restoreSignIn()).toEqual({ state: "lost" });
  });

  it("keeps nothing when it was cancelled as Google answered", async () => {
    onPoll = () => cancelSignIn();
    expect(await signIn()).toMatchObject({ ok: false, code: "aborted" });
    expect(existsSync(file)).toBe(false);
  });

  it("changes nothing when it was cancelled while it was written", async () => {
    await signInFile.keep("refresh-before");
    onWrite = async () => {
      cancelSignIn();
    };
    expect(await signIn()).toMatchObject({ ok: false, code: "aborted" });
    expect(await signInFile.read()).toMatchObject({
      refreshToken: "refresh-before",
    });
  });

  it("leaves an earlier sign-out as it was when it is cancelled just as it was kept", async () => {
    await signInFile.keep("refresh-before");
    await signOut();
    onRenamed = () => cancelSignIn();
    expect(await signIn()).toMatchObject({ ok: false, code: "aborted" });
    expect(await restoreSignIn()).toEqual({ state: "signed-out" });
  });

  it("signs nobody out when it is cancelled just as it took an older one's place", async () => {
    await signInFile.keep("refresh-before");
    onRenamed = () => cancelSignIn();
    expect(await signIn()).toMatchObject({ ok: false, code: "aborted" });
    expect(await restoreSignIn()).toEqual({ state: "lost" });
  });

  it("asks for no consent when it was cancelled before Google gave the code", async () => {
    onDeviceCode = () => cancelSignIn();
    expect(await signIn()).toMatchObject({ ok: false, code: "aborted" });
    expect(sent).toBe(0);
  });

  it("logs why nothing was kept, without the path", async () => {
    onWrite = () =>
      Promise.reject(Object.assign(new Error(file), { code: "ENOSPC" }));
    expect(await signIn()).toMatchObject({ ok: true, kept: false });
    expect(logged.join("\n")).toContain("ENOSPC");
    expect(logged.join("\n")).not.toContain(path.basename(root));
  });

  it("logs no token, on any way", async () => {
    await signIn();
    await restoreSignIn();
    refresh = () => Promise.reject(revoked());
    await restoreSignIn();
    await signOut();
    expect(logged.join("\n")).not.toMatch(/refresh-1|id-1|id of/);
  });
});
