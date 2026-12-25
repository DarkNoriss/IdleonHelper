// The owner mark of a data folder (#673): real processes, as what it is for is
// a process that dies.

import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { takeOwnerMark } from "./owner-mark";

const APP = join(import.meta.dir, "testing", "take-owner-mark.ts");
let dir = "";
const apps: { kill: () => Promise<unknown> }[] = [];

/** Starts an app on the folder; `says` is what it got. */
const startApp = () => {
  const child = Bun.spawn([process.execPath, APP, dir], {
    stdout: "pipe",
    stderr: "inherit",
  });
  const app = {
    says: async (): Promise<string> => {
      const reader = child.stdout.getReader();
      const { value } = await reader.read();
      reader.releaseLock();
      return new TextDecoder().decode(value).trim();
    },
    /** As a crash: it cleans up nothing. */
    kill: () => {
      child.kill("SIGKILL");
      return child.exited;
    },
  };
  apps.push(app);
  return app;
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "owner-mark-"));
});
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.kill()));
  rmSync(dir, { recursive: true, force: true });
});

test("a second start beside a live owner is told so", async () => {
  expect(await startApp().says()).toBe("owner");
  expect(await startApp().says()).toBe("other-app");
  expect(takeOwnerMark(dir)).toEqual({ isOwner: false, because: "other-app" });
}, 30_000);

test("after the owner died without cleaning up, the next start is the owner", async () => {
  const first = startApp();
  expect(await first.says()).toBe("owner");
  await first.kill();
  expect(await startApp().says()).toBe("owner");
}, 30_000);

test("of starts that race exactly one is the owner", async () => {
  const said = await Promise.all(
    Array.from({ length: 5 }, () => startApp().says())
  );
  expect(said.sort()).toEqual([
    "other-app",
    "other-app",
    "other-app",
    "other-app",
    "owner",
  ]);
}, 30_000);

test("a folder that cannot take the mark has no owner", () => {
  const notAFolder = join(dir, "file");
  writeFileSync(notAFolder, "");
  expect(takeOwnerMark(notAFolder)).toMatchObject({
    isOwner: false,
    because: "no-mark",
  });
});
