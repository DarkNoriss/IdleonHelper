import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import { notateNumber } from "@/lib/notateNumber";
import type {
  MineheadCycleLine,
  MineheadGameLine,
  MineheadThen,
  MineheadTurnLine,
} from "@/shared/minehead/cycle-summary";
import type { NextRun } from "@/shared/minehead/due";
import { OPPONENTS } from "@/shared/minehead/tables";
import type { MineheadAutoState } from "@/types/scripts";
import { whenText as dateText } from "../research/auto-words";
import type { AutoView } from "./auto-view";
import { chanceText, upgradeText } from "./plan-words";
import { UNKNOWN } from "./words";

const count = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

const doesText = ({
  running,
  game,
}: MineheadAutoState & {
  running: NonNullable<MineheadAutoState["running"]>;
}): string =>
  ({
    look: "looks at the Save",
    finish: "plays the unfinished game to its end",
    plan: "plans what to buy",
    buy: "buys Minehead upgrades",
    play:
      game > 0
        ? `plays game ${game} of this Run`
        : "goes to play the daily tries",
    home: "brings the character back",
  })[running];

const WHY: Record<NextRun["why"], string> = {
  noSave: "it had no Save to go by",
  oldSave: "the Save was from before the app started",
  timeUp: "daily tries are left, and the other Scripts had their turn",
  failed: "the last Run went wrong",
  stands: "an unfinished game stands",
  frozen: "the game's picture did not change",
  reset: "the daily reset is then",
  oldTries: "the Save does not show the new daily tries yet",
  unread: "a number could not be read today, and the daily reset is then",
  look: "nothing is due before then that it knows of",
};

/** What it does now, or when it comes back and why. */
export const autoText = ({ isOn, state }: AutoView): string => {
  if (!isOn) {
    return "off. Started, it plays the daily tries every day and spends Mine Currency on the plan's Minehead upgrades, by itself";
  }
  if (state === null) {
    return "on: waits for its turn in the Queue";
  }
  const { running, nextLook } = state;
  if (running !== null) {
    return `on: now it ${doesText({ ...state, running })}`;
  }
  return nextLook === null
    ? "on: waits for its turn in the Queue"
    : `on: comes back ${dateText(nextLook.at)}, because ${WHY[nextLook.why]}`;
};

const ENDED: Record<MineheadCycleLine["ended"], string> = {
  done: "done",
  timeUp: "ended after 10 minutes, with daily tries left",
  failed: "ended early",
  stands: "ended in a game, which was left standing",
  frozen: "ended: the game's picture did not change",
  stopped: "stopped",
};

const numberText = (value: number | null): string =>
  value === null ? UNKNOWN : notateNumber(value);

/** "a → b", or one of them when nothing changed; null when neither is known. */
const changeText = (
  { before, after }: Pick<MineheadCycleLine, "before" | "after">,
  of: (then: MineheadThen) => number | null
): string | null => {
  const [was, is] = [of(before), of(after)];
  if (was === null && is === null) {
    return null;
  }
  return was === is ? numberText(is) : `${numberText(was)} → ${numberText(is)}`;
};

/** The lines of one past Minehead Cycle, without its games. */
export const cycleWords = (cycle: MineheadCycleLine): string[] => {
  const { bought, games } = cycle;
  const won = games.filter(({ result }) => result === "won").length;
  const last = new Map(bought.map(({ upgrade, level }) => [upgrade, level]));
  const did = [
    games.length > 0 ? `${count(games.length, "game")} played, ${won} won` : "",
    bought.length > 0
      ? `bought ${[...last].map(([upgrade, level]) => `${upgradeText(upgrade)} to ${level}`).join(", ")}`
      : "",
  ].filter((part) => part !== "");
  const numbers = (
    [
      ["Strength", ({ strength }) => strength],
      ["base damage", ({ baseDamage }) => baseDamage],
      ["Mine Currency", ({ mineCurrency }) => mineCurrency],
      ["an hour", ({ currencyPerHour }) => currencyPerHour],
    ] as [string, (then: MineheadThen) => number | null][]
  ).flatMap(([name, of]) => {
    const text = changeText(cycle, of);
    return text === null ? [] : [`${name} ${text}`];
  });
  return [
    `${dateText(cycle.start)} · ${hoursAndMinutes((cycle.end - cycle.start) / 1000)} · ${ENDED[cycle.ended]}`,
    did.length === 0 ? "nothing changed" : did.join(" · "),
    ...(numbers.length === 0 ? [] : [numbers.join(" · ")]),
    ...(cycle.why === null ? [] : [cycle.why]),
  ];
};

const RESULT: Record<MineheadGameLine["result"], string> = {
  won: "won",
  lost: "lost",
  stands: "left standing",
  unknown: "its end was not seen",
};

export const gameText = ({
  opponent,
  result,
  confirmed,
  chance,
  takenOver,
  turns,
}: MineheadGameLine): string =>
  [
    `${OPPONENTS[opponent]?.name ?? `Opponent ${opponent + 1}`}: ${RESULT[result]}${confirmed || result === "stands" || result === "unknown" ? "" : ", not confirmed"}`,
    chance === null ? "" : `${chanceText(chance)} at START`,
    takenOver ? "had begun already" : "",
    count(turns.length, "Turn"),
  ]
    .filter((part) => part !== "")
    .join(" · ");

export const turnText = ({
  attackAfter,
  tiles,
  end,
  hit,
  hp,
  lives,
}: MineheadTurnLine): string => {
  const how = {
    attack: `Hit ${hit === null ? UNKNOWN : notateNumber(hit.shown ?? hit.worked)}`,
    life: "lost a life",
    cut: "not played to its end",
  }[end];
  return `${count(tiles, "tile")} of ${attackAfter} · ${how} · ${hp === null ? "HP not read" : `${notateNumber(hp)} HP left`} · ${count(lives, "life").replace("lifes", "lives")}`;
};
