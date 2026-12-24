// The Local save's worker (ADR 0014), checked without a clock (ADR 0043): the
// calling thread opens no file, whether the worker answers or cannot start.
// The timed check is `local-save-thread.perf.test.ts`.

import { afterEach, describe, expect, spyOn, test } from "bun:test";
import path from "node:path";
import {
  createCancellationToken,
  OperationCancelledError,
} from "../utils/cancellation-token";
import * as localSave from "./local-save";
import { createLocalSaveThread } from "./local-save-thread";

const WORKER = new URL("../workers/local-save.worker.ts", import.meta.url);
const NO_WORKER = new URL("./no-such.worker.ts", import.meta.url);
const DIR = path.join(import.meta.dir, "testing", "leveldb");

const start = (workerPath: URL, dir = DIR) => {
  const lines: string[] = [];
  const thread = createLocalSaveThread({
    workerPath,
    dir,
    log: (level, msg) => lines.push(`${level} ${msg}`),
  });
  return { thread, lines };
};

/** What would read on the calling thread; the worker has modules of its own. */
const spyOnThread = () => spyOn(localSave, "createLocalSaveReader");
let spy: ReturnType<typeof spyOnThread> | undefined;
afterEach(() => {
  spy?.mockRestore();
  spy = undefined;
});

describe("the Local save in a worker", () => {
  test("is read there, and nothing on the calling thread", async () => {
    const { thread, lines } = start(WORKER);
    const token = createCancellationToken();
    spy = spyOnThread();
    try {
      const reading = await thread.read(token);
      expect(reading).toMatchObject({
        ok: true,
        save: { cloudsaveTimer: 1360, character: "Zoë Test" },
      });
      expect(await thread.read(token)).toEqual(reading);
    } finally {
      thread.dispose();
    }
    expect(spy).not.toHaveBeenCalled();
    expect(lines).toEqual([]);
  });

  test("that cannot start leaves it unreadable: no fallback, said once", async () => {
    const { thread, lines } = start(NO_WORKER);
    const token = createCancellationToken();
    spy = spyOnThread();
    try {
      for (let i = 0; i < 2; i++) {
        expect(await thread.read(token)).toMatchObject({
          ok: false,
          problem: "no-worker",
        });
      }
    } finally {
      thread.dispose();
    }
    expect(spy).not.toHaveBeenCalled();
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/[a-z]:[\\/]/i);
    expect(lines[0]).toMatch(
      /^warn Local save worker did not start \(.+\) — nothing answers in its place$/
    );
  });

  test("says why there is no save to read", async () => {
    const { thread } = start(WORKER, path.join(DIR, "not-there"));
    try {
      expect(await thread.read(createCancellationToken())).toMatchObject({
        ok: false,
        problem: "no-folder",
      });
    } finally {
      thread.dispose();
    }
  });

  test("a cancel ends the wait, and the next read is answered", async () => {
    const { thread } = start(WORKER);
    try {
      const token = createCancellationToken();
      const pending = thread.read(token);
      token.cancel();
      await expect(pending).rejects.toBeInstanceOf(OperationCancelledError);
      expect(await thread.read(createCancellationToken())).toMatchObject({
        ok: true,
      });
    } finally {
      thread.dispose();
    }
  });

  test("a read under way when it is disposed answers that there is none", async () => {
    const { thread } = start(WORKER);
    const pending = thread.read(createCancellationToken());
    thread.dispose();
    expect(await pending).toMatchObject({ ok: false, problem: "no-worker" });
  });
});
