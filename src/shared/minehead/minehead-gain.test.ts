// The tool as it is run (#573): what it reads, and that it names nobody.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { madeDays } from "./testing/gain-cycles";

const root = mkdtempSync(join(tmpdir(), "minehead-gain-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const TOOL = join(import.meta.dir, "../../../scripts/minehead-gain.ts");
const run = (...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(
    [process.execPath, TOOL, ...args],
    { env: process.env }
  );
  return { exitCode, out: `${stdout}${stderr}` };
};

test("reads all sessions as one time, and prints no session and no path", () => {
  const dir = join(root, "a");
  mkdirSync(join(dir, "sessions"), { recursive: true });
  const { cycles, untouched, measured } = madeDays(4);
  for (const [i, session] of ["one-session", "another-session"].entries()) {
    writeFileSync(
      join(dir, "sessions", `${session}.jsonl`),
      cycles
        .slice(2 * i, 2 * i + 2)
        // Whatever else a line holds is not printed
        .map((cycle) => JSON.stringify({ ...cycle, why: "Somebody fell" }))
        .join("\n")
    );
  }
  writeFileSync(
    join(dir, "untouched-upgrades.json"),
    JSON.stringify({ ...untouched, doubledUpgrades: [], at: 5 })
  );
  writeFileSync(
    join(dir, "state.json"),
    JSON.stringify({
      measured: {
        ...measured,
        seenAt: 5,
        character: 3,
        currencyPerHour: null,
        serverHp: null,
      },
    })
  );
  const { exitCode, out } = run(dir);
  expect(out).toContain("4 Minehead Cycles, 0 of them not done");
  expect(out).toMatch(/Untouched upgrades .* now is x\d/);
  expect(out).toMatch(/by the guide's order .* now is x\d/);
  expect(out).toContain("Games: 12 tries played; 0 won, 12 lost");
  expect(out).toContain("Playing, after 30 days: not proven");
  expect(out).not.toContain("session");
  expect(out).not.toContain("Somebody");
  expect(out).not.toMatch(/character/i);
  expect(out).not.toContain(dir);
  expect(exitCode).toBe(0);
});

test("without anything to read it says so", () => {
  expect(run()).toMatchObject({ exitCode: 1 });
  const { exitCode, out } = run(join(root, "nobody"));
  expect(exitCode).toBe(1);
  expect(out.trim()).toBe("The minehead folder has no sessions folder.");
  mkdirSync(join(root, "empty", "sessions"), { recursive: true });
  expect(run(join(root, "empty")).out.trim()).toBe(
    "There is no Minehead Cycle yet."
  );
});
