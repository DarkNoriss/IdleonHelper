// The tool as it is run (#523): what it reads, and that it names nobody.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sampleCycle } from "./testing/cycle";

const root = mkdtempSync(join(tmpdir(), "construction-gain-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const TOOL = join(import.meta.dir, "../../../scripts/construction-gain.ts");
const run = (...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(
    [process.execPath, TOOL, ...args],
    { env: process.env }
  );
  return { exitCode, out: `${stdout}${stderr}` };
};
const HOUR = 3_600_000;

test("reads all sessions as one time, and prints no session and no path", () => {
  const dir = join(root, "a");
  mkdirSync(join(dir, "sessions"), { recursive: true });
  for (const [i, session] of ["one-session", "another-session"].entries()) {
    writeFileSync(
      join(dir, "sessions", `${session}.jsonl`),
      [0, 4]
        .map((h) => JSON.stringify(sampleCycle((h + 8 * i + 1) * HOUR)))
        .join("\n")
    );
  }
  const { exitCode, out } = run(dir);
  expect(exitCode).toBe(0);
  expect(out).toContain("0.5 days, 4 Construction Cycles, 0 of them not done");
  expect(out).toContain("30 days: not proven");
  expect(out).not.toContain("session");
  expect(out).not.toContain(dir);
});

test("without anything to read it says so", () => {
  expect(run()).toMatchObject({ exitCode: 1 });
  const { exitCode, out } = run(join(root, "nobody"));
  expect(exitCode).toBe(1);
  expect(out.trim()).toBe("The construction folder has no sessions folder.");
  mkdirSync(join(root, "empty", "sessions"), { recursive: true });
  expect(run(join(root, "empty")).out.trim()).toBe(
    "There are no two Construction Cycles to compare yet."
  );
});
