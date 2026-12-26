// Alchemy Auto and its past Alchemy Cycles in words.
import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import { notateNumber } from "@/lib/notateNumber";
import { bubbleAt } from "@/shared/alchemy/bubbles";
import type {
  AlchemyCycleSummary,
  PartEnd,
  Rise,
  Spending,
} from "@/shared/alchemy/cycle-summary";
import type { AlchemyJob } from "@/shared/alchemy/due";
import { CAUSE, COMES_BACK, PART_NAMES } from "@/shared/alchemy/due-words";
import { bonusValue } from "@/shared/alchemy/formulas";
import { whenText } from "../../world-7/research/auto-words";
import type { AutoView } from "./auto-view";
import { count, joined, liquidsText, materialText, timesText } from "./words";

/** What it does now, or when it comes back and why. */
export const autoText = ({ isOn, state }: AutoView): string => {
  if (!isOn) {
    return "off. Started, it does each job below that is switched on once it is due, by itself, and comes back: it spends particles, liquids, materials and coins within the limits set here";
  }
  if (state === null || (state.running === null && state.next === null)) {
    return "on: waits for its turn in the Queue";
  }
  if (state.running !== null) {
    return state.running === "look"
      ? "on: looks at the Save and plans"
      : `on: now at ${PART_NAMES[state.running]}`;
  }
  return `on: comes back ${whenText(state.next!.at)}, because ${COMES_BACK[state.next!.why]}. Nothing in the game is touched unless a job is due by then`;
};

export const failureText = ({ isOn, state }: AutoView): string | null =>
  isOn && state?.failure != null
    ? `The last Run did not do all it came for, and it tries again: ${state.failure}`
    : null;

/** What the switch of a row says. */
export const switchText = (job: AlchemyJob, isOn: boolean): string =>
  isOn
    ? "Alchemy Auto does this"
    : job === "prisma"
      ? "you do this: Alchemy Auto makes no Prisma bubble, as none can be undone"
      : "you do this";

const ENDED: Record<AlchemyCycleSummary["ended"], string> = {
  done: "done",
  failed: "a part failed",
  frozen: "ended: the game's picture did not change",
  stopped: "stopped",
};

const riseText = ({ name, from, to, bubble: flatIndex }: Rise): string => {
  const bubble = flatIndex === undefined ? undefined : bubbleAt(flatIndex);
  const levels = `${name} ${from.toLocaleString("en-US")} to ${to.toLocaleString("en-US")}`;
  const before = bubble ? bonusValue(bubble, from) : 0;
  return bubble && before > 0
    ? `${levels} (${timesText(bonusValue(bubble, to) / before)})`
    : levels;
};

const partText = ({ part, kind, why, rose }: PartEnd): string =>
  `${PART_NAMES[part]}: ${kind === "failed" ? "failed, " : ""}${joined(
    [rose.map(riseText).join(", "), why],
    "; "
  )}`;

const spentText = ({
  particles,
  liquids,
  materials,
  coins,
  fragments,
}: Spending): string =>
  [
    particles > 0 ? `${notateNumber(particles)} particles` : "",
    liquidsText(
      liquids
        .map((amount, liquid) => ({ liquid, amount }))
        .filter(({ amount }) => amount > 0)
    ),
    ...Object.entries(materials).map(([item, amount]) =>
      materialText({ item, amount })
    ),
    coins > 0 ? `${notateNumber(coins)} coins` : "",
    fragments > 0 ? count(fragments, "Prisma Fragment") : "",
  ]
    .filter((part) => part !== "")
    .join(", ");

/** The lines of one past Alchemy Cycle. */
export const cycleWords = (cycle: AlchemyCycleSummary): string[] => {
  const { before, left } = cycle.particleUpgrades;
  const spent = spentText(cycle.spent);
  // The parts that failed are in it, but for one with no turn at all.
  const isTold =
    cycle.why === null || cycle.parts.some(({ kind }) => kind === "failed");
  return [
    `${whenText(cycle.start)} · ${hoursAndMinutes((cycle.end - cycle.start) / 1000)} · ${ENDED[cycle.ended]} · it came because ${CAUSE[cycle.cause]}`,
    ...cycle.parts.map(partText),
    spent === "" ? "nothing spent" : `spent at most ${spent}`,
    ...(before === null || left === null
      ? []
      : [
          `${count(Math.max(0, before - left), "Particle upgrade")} used, ${left} left`,
        ]),
    ...(isTold ? [] : [cycle.why!]),
  ];
};
