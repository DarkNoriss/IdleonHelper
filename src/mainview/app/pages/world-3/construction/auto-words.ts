// Construction Auto and its past Construction Cycles in words.
import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import type { ConstructionCycleSummary } from "@/shared/construction/cycle-summary";
import type { ConstructionJob, NextRun } from "@/shared/construction/due";
import type { Total } from "@/shared/construction/totals";
import type { ConstructionAutoState } from "@/types/scripts";
import { whenText } from "../../world-7/research/auto-words";
import { type AutoView, isLayingStopped } from "./auto-view";
import { buildingName } from "./jobs-words";
import { amount, and, count } from "./words";

const JOBS: Record<ConstructionJob, string> = {
  buildings: "the Buildings",
  flags: "the Flags",
  trash: "the trash",
  board: "the Cog board",
  collect: "collecting",
};

const DOES: Record<NonNullable<ConstructionAutoState["running"]>, string> = {
  look: "looks at the Save and plans",
  check: "reads the totals beside the Cog board",
  buildings: "levels the Buildings",
  flags: "moves the Flags",
  trash: "trashes Surplus Cogs",
  board: "lays the Cog board",
  collect: "collects Cogs",
};

const WHY: Record<NextRun["why"], string> = {
  regular: "4 hours after the last time",
  flag: "when the next Cog slot should open",
  building: "when the next Building should be full",
  look: "to look at the Save again, as nothing was due",
  newerSave: "when a newer Save should be there",
  failed: "to try again what went wrong",
  frozen: "to try again, as the game's picture did not change",
};

const TOTALS: Record<Total, string> = {
  buildRate: "build rate",
  playerExp: "Construction EXP",
  flaggyRate: "Flaggy rate",
};

/** What it comes back for. */
export const returnText = ({ jobs, why }: NextRun): string =>
  `${WHY[why]}${jobs === "all" ? "" : `, for ${and(jobs.map((job) => JOBS[job]))} only`}`;

/** What it does now, or when it comes back. */
export const autoText = ({ isOn, state }: AutoView): string => {
  if (!isOn) {
    return "off. Started, it does each job below once it is due, by itself, and comes back: it spends salts on the Buildings, moves the Flags, trashes Surplus Cogs for good, lays the Cog board and collects Cogs";
  }
  if (state === null || (state.running === null && state.next === null)) {
    return "on: waits for its turn in the Queue";
  }
  if (state.running !== null) {
    return `on: now it ${DOES[state.running]}`;
  }
  return `on: comes back ${whenText(state.next!.at)}, ${returnText(state.next!)}. Nothing in the game is touched unless a job is due by then`;
};

export type AutoNote = { tone: "warn"; text: string };

export const autoNotes = (view: AutoView): AutoNote[] => {
  const { isOn, state } = view;
  const notes: AutoNote[] = [];
  if (isLayingStopped(view)) {
    const off = state!.formulaOff!.map(
      ({ total, screen, rules }) =>
        `the ${TOTALS[total]} is ${amount(screen)} where the formula gives ${amount(rules)}`
    );
    notes.push({
      tone: "warn",
      text: `Construction Auto moves no Cog on the Cog board until it is started again: ${and(off)}`,
    });
  }
  if (isOn && state?.failure != null) {
    notes.push({
      tone: "warn",
      text: `The last Run went wrong, and it tries again: ${state.failure}`,
    });
  }
  return notes;
};

const ENDED: Record<ConstructionCycleSummary["ended"], string> = {
  done: "done",
  failed: "a part failed",
  frozen: "ended: the game's picture did not change",
  stopped: "stopped",
};

const MAKERS = ["Nooby", "Decent", "Superb", "Ulti"] as const;

/** "Undead Shrine x9, Pantheon Shrine". */
const levelsText = (buildings: readonly number[]): string =>
  [...new Set(buildings)]
    .map((building) => {
      const times = buildings.filter((one) => one === building).length;
      return `${buildingName(building)}${times > 1 ? ` x${times}` : ""}`;
    })
    .join(", ");

/** The lines of one past Construction Cycle. */
export const cycleWords = (cycle: ConstructionCycleSummary): string[] => {
  const { collected, drags, finished, opened, paid, rates, trashed } = cycle;
  const cogs = [
    collected.jewel > 0 ? count(collected.jewel, "Jewel Cog") : "",
    ...collected.byMaker.map((n, maker) =>
      n > 0 ? `${n} ${MAKERS[maker]}` : ""
    ),
    collected.unknown > 0 ? `${collected.unknown} of a kind not told` : "",
  ].filter((part) => part !== "");
  const did = [
    finished.length > 0 ? `built ${levelsText(finished)}` : "",
    paid.length > 0
      ? `paid ${levelsText(paid.map(({ building }) => building))}`
      : "",
    opened.length > 0 ? `${count(opened.length, "Cog slot")} opened` : "",
    trashed > 0 ? `${count(trashed, "Cog")} trashed` : "",
    drags > 0 ? `Cog board laid with ${count(drags, "drag")}` : "",
    cogs.length > 0 ? `collected ${cogs.join(", ")}` : "",
  ].filter((part) => part !== "");
  return [
    `${whenText(cycle.start)} · ${hoursAndMinutes((cycle.end - cycle.start) / 1000)} · ${ENDED[cycle.ended]}${cycle.hunt === undefined ? "" : ` · Hunt round ${cycle.hunt.round}`}`,
    did.length === 0 ? "nothing changed" : did.join(" · "),
    ...(rates?.after == null
      ? []
      : [
          `build rate ${amount(rates.before.buildRate)} before, ${amount(rates.after.buildRate)} after; Flaggy rate ${amount(rates.before.flaggyRate)} before, ${amount(rates.after.flaggyRate)} after`,
        ]),
    ...(cycle.why === null ? [] : [cycle.why]),
  ];
};
