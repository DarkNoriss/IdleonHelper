// The one table of the Due list (#674, ADR 0092), in the order of the day: the
// short entries, then the Daily steps. The order has reasons and is reviewed
// like code. A new entry is a new row, and `table.test.ts` says what it lacks.
// It runs in a worker: no row may read the clock, the game or the disk.
import {
  constructionDue,
  constructionPart,
  constructionPlan,
} from "./construction";
import { type DueRow, summaryLine } from "./entry";
import { mineheadDue, mineheadPlan } from "./minehead";
import { researchDue, researchPlan } from "./research";
import { sushiDue } from "./sushi";

const CONSTRUCTION = "world3.construction.construction";

export const DUE_TABLE: readonly DueRow[] = [
  {
    id: "buildings",
    kind: "short",
    step: "construction",
    name: "Buildings",
    script: { id: CONSTRUCTION, jobs: ["buildings"] },
    due: constructionPart("buildings"),
    spends: "refinery salts, for the levels of the Buildings",
    startsOn: false,
    page: "world3/construction",
    summary: summaryLine("Buildings", "finished, paid and put in Build slots"),
  },
  {
    id: "flags",
    kind: "short",
    step: "construction",
    name: "Flags",
    script: { id: CONSTRUCTION, jobs: ["flags"] },
    due: constructionPart("flags"),
    spends: "nothing",
    startsOn: false,
    page: "world3/construction",
    summary: summaryLine("Flags", "moved to the next Cog slots"),
  },
  {
    id: "jewelCogs",
    kind: "short",
    step: "construction",
    name: "Jewel Cogs",
    script: { id: CONSTRUCTION, jobs: ["jewelCogs"] },
    due: constructionPart("jewelCogs"),
    spends: "nothing but the day's Jewel Cogs",
    startsOn: false,
    page: "world3/construction",
    summary: summaryLine("Jewel Cogs", "collected"),
  },
  {
    id: "construction",
    kind: "step",
    name: "Construction",
    script: { id: CONSTRUCTION, jobs: "all" },
    due: constructionDue,
    plan: constructionPlan,
    spends: "refinery salts; Surplus Cogs are trashed for good",
    startsOn: false,
    page: "world3/construction",
    summary: summaryLine("Construction", "all its jobs are done"),
  },
  {
    id: "sushi",
    kind: "step",
    name: "Sushi Station",
    script: { id: "world7.sushiStation.sushi", jobs: "all" },
    due: sushiDue,
    spends: "bucks on upgrades, Shaker uses and fuel",
    startsOn: false,
    page: "world7/sushi-station",
    summary: summaryLine("Sushi Station", "a Cycle ran to its end"),
  },
  {
    id: "research",
    kind: "step",
    name: "Research",
    script: { id: "world7.research.research", jobs: "all" },
    due: researchDue,
    plan: researchPlan,
    spends: "the day's Observation rolls, and Research Points on Grid squares",
    startsOn: false,
    page: "world7/research",
    summary: summaryLine("Research", "all its jobs are done"),
  },
  {
    id: "minehead",
    kind: "step",
    name: "Minehead",
    script: { id: "world7.minehead.minehead", jobs: "all" },
    due: mineheadDue,
    plan: mineheadPlan,
    spends: "the daily tries, and Mine Currency on Minehead upgrades",
    startsOn: false,
    page: "world7/minehead",
    summary: summaryLine("Minehead", "the daily tries are played"),
  },
];
