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
import { tmpdir } from "node:os";
import path from "node:path";
import { fakeSecretBox } from "./fake-secret-box";
import { createSignInFile } from "./sign-in-file";

let root = "";
let file = "";

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "sign-in-file-"));
  // The folder is not there on a first sign-in.
  file = path.join(root, "home", "sign-in.dat");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const signInFile = (user = 1) =>
  createSignInFile({ file, box: fakeSecretBox(user) });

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

  it("reads as none when it is not there", async () => {
    expect(await signInFile().read()).toEqual({ state: "none" });
  });

  it("reads as none for another Windows user, who can replace it", async () => {
    await signInFile(1).keep("token-a");
    expect(await signInFile(2).read()).toEqual({ state: "none" });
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
  ])("reads as none when it is %s", async (_name, bytes) => {
    mkdirSync(path.dirname(file));
    writeFileSync(file, bytes);
    expect(await signInFile().read()).toEqual({ state: "none" });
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
      file,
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

  it("is gone after a remove, which is fine twice", async () => {
    await signInFile().keep("token-a");
    await signInFile().remove();
    expect(existsSync(file)).toBe(false);
    await signInFile().remove();
    expect(await signInFile().read()).toEqual({ state: "none" });
  });

  it("takes what a build left half written with it, but not a write in progress", async () => {
    await signInFile().keep("token-a");
    writeFileSync(`${file}.old.tmp`, "sealed");
    const hourAgo = Date.now() / 1000 - 3600;
    utimesSync(`${file}.old.tmp`, hourAgo, hourAgo);
    writeFileSync(`${file}.new.tmp`, "sealed");
    await signInFile().remove();
    expect(readdirSync(path.dirname(file))).toEqual(["sign-in.dat.new.tmp"]);
  });

  it("drops a revoked token, but not a newer one of another build", async () => {
    await signInFile().keep("token-new");
    await signInFile().removeIfHolds("token-old");
    expect(await signInFile().read()).toMatchObject({
      refreshToken: "token-new",
    });
    await signInFile().removeIfHolds("token-new");
    expect(existsSync(file)).toBe(false);
  });
});
