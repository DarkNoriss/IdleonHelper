import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import type { ResearchCycleLine } from "@/shared/research/cycle-summary";
import { isLayoutStopped } from "@/shared/research/due-now";
import { OBSERVATIONS, SQUARES, squareAt } from "@/shared/research/tables";
import { GAME_MAPS } from "@/shared/research/world-map";
import type { ResearchAutoState } from "@/types/scripts";
import { type AutoView, investmentOf } from "./auto-view";
import { count } from "./words";

const DAY_MS = 24 * 60 * 60 * 1000;

const rateText = (perHour: number | null): string =>
  perHour === null ? "not read" : Math.round(perHour).toLocaleString("en-US");

export const whenText = (at: number): string =>
  new Date(at).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const DOES: Record<NonNullable<ResearchAutoState["running"]>, string> = {
  look: "looks at the Save",
  check: "checks the Research screen",
  observations: "is on an Observation trip",
  buy: "buys Grid squares",
  lenses: "places the Lenses",
  shapes: "places the Grid shapes",
  home: "brings the character back",
};

/** What it does now, or when it looks again. */
export const autoText = ({ isOn, state }: AutoView): string => {
  if (!isOn) {
    return "off. Started, it does each job below once it is due, by itself, and comes back: it uses the rolls, spends the Research Points and changes the layout";
  }
  if (state === null || (state.running === null && state.nextLookAt === null)) {
    return "on: waits for its turn in the Queue";
  }
  if (state.running !== null) {
    return `on: now it ${DOES[state.running]}`;
  }
  return `on: looks at the Save again ${whenText(state.nextLookAt!)}. Nothing in the game is touched unless a job is due by then`;
};

const aboutDays = (days: number): string =>
  days < 1 ? "within a day" : `in about ${count(Math.round(days), "day")}`;

/** That the lower rate is on purpose; null while it is not lower. */
export const investmentText = (view: AutoView, now: number): string | null => {
  const investment = investmentOf(view);
  if (investment === null) {
    return null;
  }
  const forecast = view.state?.forecast ?? null;
  const left = (days: number | null): number | null =>
    forecast === null || days === null
      ? null
      : Math.max(0, days - (now - forecast.at) / DAY_MS);
  const rateBack = left(forecast?.rateBack ?? null);
  const totalAhead = left(forecast?.totalAhead ?? null);
  return `EXP per hour is lower on purpose since ${whenText(investment.since)}: the Lenses collect Insight first. It was ${rateText(investment.perHour)}${
    rateBack === null ? "" : `, and is back ${aboutDays(rateBack)}`
  }${totalAhead === null ? "" : `; the total is ahead ${aboutDays(totalAhead)}`}${rateBack === null && totalAhead === null ? "" : " (estimate)"}`;
};

export type AutoNote = { tone: "warn" | "info"; text: string };

export const autoNotes = (view: AutoView, now: number): AutoNote[] => {
  const { isOn, state } = view;
  const notes: AutoNote[] = [];
  const add = (tone: AutoNote["tone"], text: string | null): void => {
    if (text !== null) {
      notes.push({ tone, text });
    }
  };
  if (state !== null && isLayoutStopped(view)) {
    const { predicted, read } = state.formulaOff!;
    add(
      "warn",
      `Research Auto moves no Lens and no Grid shape until it is started again: the screen shows ${rateText(read)} EXP per hour where the formula gives ${rateText(predicted)}, more than 1% off`
    );
  }
  if (isOn && state?.failure != null) {
    add(
      "warn",
      `The last Run went wrong, and it tries again: ${state.failure}`
    );
  }
  if (state?.leftFrom != null) {
    add(
      "warn",
      `Research Auto took the character from ${GAME_MAPS.get(state.leftFrom)?.name ?? `map ${state.leftFrom}`} and did not bring it back${isOn ? ": it does with the next Run" : ""}`
    );
  }
  add("info", investmentText(view, now));
  return notes;
};

const ENDED: Record<ResearchCycleLine["ended"], string> = {
  done: "done",
  failed: "ended early",
  frozen: "ended: the game's picture did not change",
  stopped: "stopped",
};

const list = (parts: readonly string[]): string => parts.join(", ");

/** The lines of one past Research Cycle. */
export const cycleWords = (cycle: ResearchCycleLine): string[] => {
  const { bought, found, lensesMoved, shapesMoved, rollsUsed } = cycle;
  const did = [
    rollsUsed > 0 ? `${count(rollsUsed, "roll")} used` : "",
    found.length > 0
      ? `found ${list(found.map((o) => OBSERVATIONS[o]?.name ?? `Observation ${o + 1}`))}`
      : "",
    bought.length > 0
      ? `bought ${list(bought.map(({ square, level }) => `${squareAt(square)} ${SQUARES.get(square)?.name ?? ""} to ${level}`))}`
      : "",
    lensesMoved > 0 ? `${count(lensesMoved, "Lens", "Lenses")} moved` : "",
    shapesMoved > 0 ? `${count(shapesMoved, "Grid shape")} moved` : "",
  ].filter((part) => part !== "");
  const { rateBefore, rateAfter } = cycle;
  return [
    `${whenText(cycle.start)} · ${hoursAndMinutes((cycle.end - cycle.start) / 1000)} · ${ENDED[cycle.ended]}`,
    did.length === 0 ? "nothing changed" : did.join(" · "),
    ...(rateBefore === null && rateAfter === null
      ? []
      : [
          `EXP per hour ${rateText(rateBefore)} before, ${rateText(rateAfter)} after`,
        ]),
    ...(cycle.why === null ? [] : [cycle.why]),
  ];
};
