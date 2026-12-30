import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fakeSecretBox } from "./fake-secret-box";
import { createSignInFile, type SignInDisk } from "./sign-in-file";

let root = "";
let file = "";

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "sign-in-file-"));
  // The folder is not there on a first sign-in.
  file = path.join(root, "home", "sign-in.dat");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const signInFile = (user = 1, disk?: Partial<SignInDisk>) =>
  createSignInFile({
    fileOf: () => file,
    box: fakeSecretBox(user),
    disk: { readFile, writeFile, rename, unlink, ...disk },
  });

const full = () =>
  Promise.reject(Object.assign(new Error(file), { code: "EIO" }));

describe("the sign-in file", () => {
  it("gives another build the token one build kept", async () => {
    await signInFile().keep("token-a");
    expect(await signInFile().read()).toEqual({
      state: "kept",
      refreshToken: "token-a",
    });
  });

  it("never holds the token in clear text", async () => {
    await signInFile().keep("token-a");
    expect(readFileSync(file).includes("token-a")).toBe(false);
  });

  it("reads as none when it is not in its folder", async () => {
    mkdirSync(path.dirname(file));
    expect(await signInFile().read()).toEqual({ state: "none" });
  });

  it("does not call a folder that is not there a sign-out, which makes it", async () => {
    expect(await signInFile().read()).toEqual({ state: "never" });
    await signInFile().remove();
    expect(await signInFile().read()).toEqual({ state: "none" });
  });

  it.each([
    ["no folder", () => {}, "never"],
    ["no file", () => mkdirSync(path.dirname(file)), "none"],
    // The older token is gone, and only a sign-out may take a file away.
    ["an older file", () => signInFile().keep("token-old"), "lost"],
  ])(
    "is as before a write that is taken back, with %s",
    async (_name, before, state) => {
      await before();
      const takeBack = await signInFile().keep("token-a");
      await takeBack();
      expect(await signInFile().read()).toEqual({ state } as never);
    }
  );

  it("does not take a moment without the file, as in a rename, for a sign-out", async () => {
    await signInFile().keep("token-a");
    let reads = 0;
    const file2 = signInFile(1, {
      readFile: (from) =>
        reads++ === 0
          ? Promise.reject(Object.assign(new Error(from), { code: "ENOENT" }))
          : readFile(from),
    });
    expect(await file2.read()).toMatchObject({ refreshToken: "token-a" });
  });

  it("removes no newer file than the one it is told of, however late", async () => {
    await signInFile().keep("token-a");
    const changedAt = await signInFile().changedAt();
    await Bun.sleep(20);
    let tries = 0;
    const slow = signInFile(1, {
      unlink: async (from) => {
        if (tries++ === 0) {
          // Another build signs in while this one waits for its turn.
          await signInFile().keep("token-b");
          throw Object.assign(new Error(from), { code: "EBUSY" });
        }
        await unlink(from);
      },
    });
    expect(await slow.remove(changedAt)).toBe(false);
    expect(await signInFile().read()).toMatchObject({
      refreshToken: "token-b",
    });
  });

  it("takes back no token of another build", async () => {
    const takeBack = await signInFile().keep("token-a");
    await signInFile().keep("token-b");
    await takeBack();
    expect(await signInFile().read()).toMatchObject({
      refreshToken: "token-b",
    });
  });

  it("tells one write of it from the next", async () => {
    expect(await signInFile().changedAt()).toBeNull();
    await signInFile().keep("token-a");
    const first = await signInFile().changedAt();
    expect(await signInFile().changedAt()).toBe(first);
    await Bun.sleep(20);
    await signInFile().keep("token-b");
    expect(await signInFile().changedAt()).not.toBe(first);
  });

  it("reads as lost for another Windows user, who can replace it", async () => {
    await signInFile(1).keep("token-a");
    const before = readFileSync(file);
    expect(await signInFile(2).read()).toEqual({ state: "lost" });
    expect(readFileSync(file)).toEqual(before);
    await signInFile(2).keep("token-b");
    expect(await signInFile(2).read()).toMatchObject({
      refreshToken: "token-b",
    });
  });

  it.each([
    ["empty", new Uint8Array()],
    ["damaged", new Uint8Array([1, 2, 3])],
    ["no JSON", fakeSecretBox(1).seal(Buffer.from("token-a"))],
    ["null", fakeSecretBox(1).seal(Buffer.from("null"))],
    [
      "without a token",
      fakeSecretBox(1).seal(Buffer.from('{"refreshToken":7}')),
    ],
  ])("reads as lost, and stays, when it is %s", async (_name, bytes) => {
    mkdirSync(path.dirname(file));
    writeFileSync(file, bytes);
    expect(await signInFile().read()).toEqual({ state: "lost" });
    expect(new Uint8Array(readFileSync(file))).toEqual(new Uint8Array(bytes));
    await signInFile().keep("token-b");
    expect(await signInFile().read()).toMatchObject({
      refreshToken: "token-b",
    });
  });

  it("does not call a file it cannot open a sign-out", async () => {
    // A folder in its place stands for any read error but "not there".
    mkdirSync(file, { recursive: true });
    expect(await signInFile().read()).toEqual({ state: "unknown" });
  });

  it("is whole at every moment while two builds write it", async () => {
    const tokens = Array.from({ length: 20 }, (_, i) =>
      `token-${i}-`.padEnd(5000, "x")
    );
    const [one, two] = [signInFile(), signInFile()];
    await one.keep(tokens[0]!);
    let isWriting = true;
    const seen: unknown[] = [];
    const reader = (async () => {
      while (isWriting) {
        seen.push(await signInFile().read());
        await Bun.sleep(1);
      }
    })();
    await Promise.all(
      tokens.map((token, i) => (i % 2 === 0 ? one : two).keep(token))
    );
    isWriting = false;
    await reader;

    expect(seen.length).toBeGreaterThan(0);
    for (const read of [...seen, await one.read()]) {
      // A read can meet the rename; it is then unknown, never a broken token.
      if ((read as { state: string }).state !== "unknown") {
        expect(tokens).toContain(
          (read as { refreshToken: string }).refreshToken
        );
      }
    }
    expect(readdirSync(path.dirname(file))).toEqual(["sign-in.dat"]);
  });

  it("keeps the old sign-in and leaves no other file when sealing fails", async () => {
    await signInFile().keep("token-a");
    const broken = createSignInFile({
      fileOf: () => file,
      box: {
        ...fakeSecretBox(1),
        seal: () => {
          throw new Error("no DPAPI");
        },
      },
    });
    await expect(broken.keep("token-b")).rejects.toThrow("no DPAPI");
    expect(await signInFile().read()).toMatchObject({
      refreshToken: "token-a",
    });
    expect(readdirSync(path.dirname(file))).toEqual(["sign-in.dat"]);
  });

  it("writes only sealed bytes, to a file of its own that it then renames", async () => {
    const did: string[] = [];
    await signInFile(1, {
      writeFile: async (to, data, options) => {
        did.push(to === file ? "write in place" : "write");
        expect(Buffer.from(data).includes("token-a")).toBe(false);
        await writeFile(to, data, options);
      },
      rename: async (from, to) => {
        did.push("rename");
        expect(to).toBe(file);
        await rename(from, to);
      },
    }).keep("token-a");
    expect(did).toEqual(["write", "rename"]);
  });

  it.each([
    [
      "the write stops half way",
      {
        writeFile: async (to: string) => {
          writeFileSync(to, "half");
          await full();
        },
      },
    ],
    ["the rename fails", { rename: full }],
  ])(
    "keeps the old sign-in and leaves no other file when %s",
    async (_name, disk) => {
      await signInFile().keep("token-a");
      await expect(signInFile(1, disk).keep("token-b")).rejects.toMatchObject({
        code: "EIO",
      });
      expect(await signInFile().read()).toMatchObject({
        refreshToken: "token-a",
      });
      expect(readdirSync(path.dirname(file))).toEqual(["sign-in.dat"]);
    }
  );

  it("changes nothing when the sign-in is cancelled before the rename", async () => {
    await signInFile().keep("token-a");
    const cancel = new AbortController();
    const cancelled = signInFile(1, {
      writeFile: async (...args) => {
        await writeFile(...args);
        cancel.abort();
      },
    }).keep("token-b", cancel.signal);
    await expect(cancelled).rejects.toThrow();
    expect(await signInFile().read()).toMatchObject({
      refreshToken: "token-a",
    });
    expect(readdirSync(path.dirname(file))).toEqual(["sign-in.dat"]);
  });

  it("is gone after a remove, which is fine twice", async () => {
    await signInFile().keep("token-a");
    await signInFile().remove();
    expect(existsSync(file)).toBe(false);
    await signInFile().remove();
    expect(await signInFile().read()).toEqual({ state: "none" });
  });

  it("takes away what a build left half written, but not a write in progress", async () => {
    await signInFile().keep("token-a");
    writeFileSync(`${file}.old.tmp`, "sealed");
    const hourAgo = Date.now() / 1000 - 3600;
    utimesSync(`${file}.old.tmp`, hourAgo, hourAgo);
    writeFileSync(`${file}.new.tmp`, "sealed");
    await signInFile().removeLeftBehind();
    expect(readdirSync(path.dirname(file)).sort()).toEqual([
      "sign-in.dat",
      "sign-in.dat.new.tmp",
    ]);
  });

  it("is lost, not signed out, once it is blanked", async () => {
    await signInFile().keep("token-a");
    await signInFile().blank();
    expect(await signInFile().read()).toEqual({ state: "lost" });
    expect(readFileSync(file)).toHaveLength(0);
  });

  it("makes no file by a blank", async () => {
    await signInFile().blank();
    mkdirSync(path.dirname(file));
    await signInFile().blank();
    expect(existsSync(file)).toBe(false);
  });
});
