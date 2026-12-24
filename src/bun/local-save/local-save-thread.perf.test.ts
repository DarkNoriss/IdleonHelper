// The Local save read off the Bun main thread (ADR 0014), timed, on a made-up
// save as large as a real one: reading it takes longer than the budget, and
// the main thread is never held for it. A wall-clock bound, so
// `bun run test:perf` runs it, not the gate (ADR 0043).

import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCancellationToken } from "../utils/cancellation-token";
import { maskedCrc32c } from "./leveldb";
import { createLocalSaveThread } from "./local-save-thread";
import { madeUpSave, NAMES } from "./testing/made-up-saves";

/** ADR 0014: the most the Bun main thread computes in one go. */
const BUDGET_MS = 50;
const LOG_BLOCK = 32_768;

const varint = (value: number): Buffer => {
  const bytes: number[] = [];
  for (; value >= 0x80; value = Math.floor(value / 128)) {
    bytes.push((value % 128) | 0x80);
  }
  return Buffer.from([...bytes, value]);
};

/** One write as a LevelDB log: a batch cut into a record per block. */
const logOf = (key: string, value: Buffer): Buffer => {
  const head = Buffer.alloc(13);
  head.writeBigUInt64LE(1n, 0);
  head.writeUInt32LE(1, 8);
  head[12] = 1;
  const batch = Buffer.concat([
    head,
    varint(key.length),
    Buffer.from(key, "latin1"),
    varint(value.length),
    value,
  ]);
  const records: Buffer[] = [];
  const room = LOG_BLOCK - 7;
  for (let at = 0; at < batch.length; at += room) {
    const data = batch.subarray(at, at + room);
    const isLast = at + room >= batch.length;
    const type = at === 0 ? (isLast ? 1 : 2) : isLast ? 4 : 3;
    const record = Buffer.concat([Buffer.alloc(6), Buffer.from([type]), data]);
    record.writeUInt32LE(maskedCrc32c(record.subarray(6)), 0);
    record.writeUInt16LE(data.length, 4);
    records.push(record);
  }
  return Buffer.concat(records);
};

test("the main thread is never held longer than the budget while a 5 MB save is read", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "made-up-local-save-"));
  const save = madeUpSave({
    minimizeTime: "i1700000000",
    cloudsaveTimer: 1,
    character: "Sample3",
    names: NAMES,
    filler: "MadeUpItem".repeat(515_000),
  });
  writeFileSync(
    path.join(dir, "000001.log"),
    logOf("_made-up:mySave", Buffer.from(`\u0001${save}`, "latin1"))
  );
  const thread = createLocalSaveThread({
    workerPath: new URL("../workers/local-save.worker.ts", import.meta.url),
    dir,
    log: () => {},
  });
  let last = performance.now();
  let longest = 0;
  const tick = setInterval(() => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  }, 5);
  try {
    expect(await thread.read(createCancellationToken())).toMatchObject({
      ok: true,
      save: { character: "Sample3", bytes: save.length + 1 },
    });
    expect(Math.max(longest, performance.now() - last)).toBeLessThan(BUDGET_MS);
  } finally {
    clearInterval(tick);
    thread.dispose();
    rmSync(dir, { recursive: true, force: true });
  }
});
