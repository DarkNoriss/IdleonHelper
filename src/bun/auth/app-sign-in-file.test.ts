import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createAppSignInFile } from "./app-sign-in-file";
import { fakeSecretBox } from "./fake-secret-box";

let root = "";
const warned: string[] = [];
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "app-sign-in-"));
  warned.length = 0;
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const fileIn = (home: () => string) =>
  createAppSignInFile({
    home,
    box: fakeSecretBox(1),
    warn: (message) => warned.push(message),
  });

describe("the place of the shared sign-in", () => {
  it("is a folder of its own in the home folder", async () => {
    await fileIn(() => root).keep("token-a");
    expect(existsSync(path.join(root, ".idleon-helper", "sign-in.dat"))).toBe(
      true
    );
    expect(warned).toEqual([]);
  });

  it("is not looked for before it is needed", () => {
    let asked = 0;
    fileIn(() => {
      asked++;
      return root;
    });
    expect(asked).toBe(0);
  });

  it.each([
    [
      "that throws",
      () => {
        throw new Error("no home");
      },
    ],
    ["that is empty", () => ""],
    ["that is relative", () => "made-up-home"],
  ])("is nowhere with a home %s", async (_name, home) => {
    const file = fileIn(home);
    // Not "none": that would sign out the windows.
    expect(await file.read()).toEqual({ state: "lost" });
    await expect(file.keep("token-a")).rejects.toMatchObject({
      code: "NO_HOME",
    });
    await file.blank();
    await file.remove();
    await file.removeLeftBehind();
    expect(existsSync("made-up-home")).toBe(false);
    expect(warned).toHaveLength(1);
    expect(warned[0]).not.toContain("made-up-home");
  });
});
