// The wall between the tests and the real game: the app's own backend start is
// the only one that passes the live switch, and it refuses to run here.

import { describe, expect, mock, test } from "bun:test";
import { join } from "node:path";
import { Glob } from "bun";

// No backend stands there, so nothing starts even if the refusal is gone.
mock.module("../paths", () => ({ backendDir: () => "no-backend-here" }));
mock.module("../utils/index", () => ({
  logger: { log: () => {}, warn: () => {}, error: () => {} },
}));
const { startBackend } = await import("./backend-process");

const ROOT = join(import.meta.dir, "../../..");

describe("the app's own backend start", () => {
  test("refuses to run under bun test", async () => {
    await expect(
      startBackend({ onLine: () => {}, onExit: () => {} })
    ).rejects.toThrow("does not start under bun test");
  });

  test("is the only one that passes the live switch", async () => {
    // Written with a class, so this file does not match it.
    const quoted = /["'`]--[l]ive["'`]/;
    const naming: string[] = [];
    for await (const file of new Glob("{src,scripts}/**/*.{ts,tsx}").scan(
      ROOT
    )) {
      if (quoted.test(await Bun.file(join(ROOT, file)).text())) {
        naming.push(file.replaceAll("\\", "/"));
      }
    }
    expect(naming).toEqual(["src/bun/backend/backend-process.ts"]);
  });
});
