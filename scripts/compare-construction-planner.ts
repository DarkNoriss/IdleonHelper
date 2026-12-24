import { solver } from "../src/bun/scripts/world3/construction/construction-solver";
import { getKeyFromPosition } from "../src/bun/scripts/world3/construction/construction-utils";
/**
 * The new Construction planner against the old solver, both boards scored by
 * the new rules. Goes when the old solver goes (#517).
 *
 *   bun scripts/compare-construction-planner.ts [seconds] [runs] [save.json]
 *
 * Without a file it plans the Sample Save. The old solver has a time limit, so
 * its answers differ from run to run, and it overruns the limit.
 */
import { parseConstruction } from "../src/parsers/construction";
import { parseConstructionSave } from "../src/parsers/construction-save";
import { countDrags } from "../src/shared/construction/cog-moves";
import {
  type GoalWeights,
  goalScore,
  goalWeights,
} from "../src/shared/construction/goal";
import { type PlanOptions, planCogs } from "../src/shared/construction/plan";
import { constructionCogs, layCogs } from "../src/shared/construction/rules";
import { GEM_SHOP } from "../src/shared/construction/testing/sample";
import type { OptimalStep } from "../src/types/construction";

const [seconds = "60", runs = "3", file] = process.argv.slice(2);
const read = JSON.parse(
  await Bun.file(file ?? "docs/game-data/sample-save.json").text()
);
const raw = file
  ? (read.save ?? read)
  : { ...read, data: { ...read.data, ...GEM_SHOP } };
const save = parseConstructionSave(raw);
if (save === null) {
  throw new Error("no Construction in this Save");
}
const account = constructionCogs(save);
const now = layCogs(account);
const rates = now.rates();
const weights = goalWeights(save, "auto");
const alone = { buildRate: 0, constructionExp: 0, flaggyRate: 0 };

const line = (name: string, layout: ArrayLike<number>, ms: number): void => {
  const board = layCogs(account, layout);
  const after = board.rates();
  const score = goalScore(save, weights);
  const cells = [
    after.buildRate / rates.buildRate,
    after.constructionExp / rates.constructionExp,
    after.flaggyRate / rates.flaggyRate,
    Math.exp(score(board) - score(now)),
  ].map((times) => times.toFixed(4));
  const drags = countDrags(account.layout, layout);
  console.log(
    `| ${[name, ...cells, drags, `${(ms / 1000).toFixed(1)} s`].join(" | ")} |`
  );
};

console.log("| Plan | Build | EXP | Flaggy | Combined | Drags | Time |");
console.log("| --- | --- | --- | --- | --- | --- | --- |");

const planned = (
  name: string,
  goal: "auto" | "build" | "exp" | GoalWeights,
  scope: PlanOptions["scope"]
): void => {
  const start = performance.now();
  const { layout } = planCogs(save, goal, { scope });
  line(`new, ${name}`, layout, performance.now() - start);
};
planned("build alone, board alone", { ...alone, buildRate: 1 }, "board");
planned("EXP alone, board alone", { ...alone, constructionExp: 1 }, "board");
planned("Auto, board alone", "auto", "board");
planned("Auto", "auto", "all");
planned("goal build", "build", "all");
planned("goal EXP", "exp", "all");

const placeOf = ({ location, x, y }: OptimalStep["from"]): number =>
  getKeyFromPosition(location, x, y);
for (const focus of ["buildRate", "exp", "flaggy"] as const) {
  for (let run = 1; run <= Number(runs); run++) {
    const start = performance.now();
    const answer = await solver(
      parseConstruction(raw),
      { focus, flaggy: 1 },
      Number(seconds) * 1000
    );
    const laid = layCogs(account);
    for (const { from, to } of answer?.steps ?? []) {
      laid.swap(placeOf(from), placeOf(to));
    }
    line(`old, ${focus}, run ${run}`, laid.layout, performance.now() - start);
  }
}
