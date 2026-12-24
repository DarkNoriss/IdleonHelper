// The tool as it is run (#422): what it reads, and that it names nobody.
import { afterAll, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sampleSave from "../../../docs/game-data/sample-save.json";
import { playCycles } from "./testing/played-cycles";

const root = mkdtempSync(join(tmpdir(), "research-gain-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const TOOL = join(import.meta.dir, "../../../scripts/research-gain.ts");

const run = (...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(
    [process.execPath, TOOL, ...args],
    { env: process.env }
  );
  return { exitCode, out: `${stdout}${stderr}` };
};

const SESSION = "11111111-2222-3333-4444-555555555555";
mkdirSync(join(root, "sessions"));
const { cycles } = playCycles(2);
writeFileSync(
  join(root, "sessions", `${SESSION}.jsonl`),
  cycles.map((cycle) => `${JSON.stringify(cycle)}\n`).join("")
);
mkdirSync(join(root, "forecasts"));
writeFileSync(
  join(root, "forecasts", `${SESSION}.json`),
  JSON.stringify({
    days: [
      { planned: 0, leftAlone: 0 },
      { planned: 5, leftAlone: 10 },
      { planned: 15, leftAlone: 20 },
    ],
  })
);

it("prints the table with the kept forecast, and no names or paths", () => {
  const { exitCode, out } = run(root);
  expect(out).toContain("The Research forecast is the one kept at the start.");
  expect(out).toMatch(/newest +48\.0 .* -25\.0% /);
  expect(out).not.toContain(SESSION);
  expect(out).not.toContain(root);
  expect(exitCode).toBe(0);
});

it("starts from an earlier Save beside it", () => {
  // Without its Grid shapes, whose plan takes seconds.
  const research = JSON.parse(sampleSave.data.Research) as unknown[];
  research[6] = [];
  const sample = join(root, "sample.json");
  writeFileSync(
    sample,
    JSON.stringify({
      ...sampleSave,
      data: { ...sampleSave.data, Research: JSON.stringify(research) },
    })
  );
  const { exitCode, out } = run(root, sample);
  expect(out).toContain("(an earlier one)");
  expect(exitCode).toBe(0);
});

it("names a file it cannot read by its place, not its path", () => {
  const { exitCode, out } = run(root, join(root, "nobody.json"));
  expect(out.trim()).toBe("Raw Save 1 cannot be read.");
  expect(exitCode).toBe(1);
});
