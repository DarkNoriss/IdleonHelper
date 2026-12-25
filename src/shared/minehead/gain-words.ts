// What `scripts/minehead-gain.ts` prints (#573). It names no character, no
// player and no file.
import {
  MOST_IDLE_DAYS,
  type MineheadGain,
  type Reason,
  type StrengthGap,
  VERDICT_DAYS,
  type Verdict,
} from "./gain";
import { OPPONENTS } from "./tables";

const twoDigits = (n: number): string => String(n).padStart(2, "0");

/** The day where the player is. */
const dayText = (at: number): string => {
  const date = new Date(at);
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
};

const count = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;
const tries = (n: number): string => count(n, "daily try", "daily tries");
const times = (n: number): string => `x${n.toFixed(2)}`;

const UNITS = [
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
] as const;
const big = (value: number): string => {
  const unit = UNITS.find(([size]) => value >= size);
  return unit === undefined
    ? String(Math.round(value))
    : `${(value / unit[0]).toFixed(2)}${unit[1]}`;
};

const GAPS: Record<StrengthGap | "guide", string> = {
  nothingBought: "nothing was bought yet",
  levels: "the summaries do not say every level",
  measured: "nothing measured in the game is kept, or not all of it",
  outside:
    "no lost game of Minehead Auto shows today's bonuses from outside: the next one will",
  opponent: "the summaries do not say which Opponent is next",
  guide:
    "what the guide's order would have given is not known: the summaries lack the Research level or a cost",
};

/** Two Strengths further apart than this are not the noise of the games. */
const MOST_APART = 0.1;

const strengthLines = ({ strength, bought }: MineheadGain): string[] => {
  const spent = `Bought by Minehead Auto: ${count(bought.levels, "level")} for ${big(bought.mineCurrency)} Mine Currency.`;
  if ("unknown" in strength) {
    return [`Strength cannot be compared: ${GAPS[strength.unknown]}.`, spent];
  }
  const { now, untouched, guide, kept } = strength;
  const against = (name: string, value: number): string =>
    `  ${name.padEnd(24)}${big(value).padStart(9)}  now is ${times(now / value)} that`;
  return [
    "Strength, all with today's bonuses from outside; modelled",
    `  ${"now".padEnd(24)}${big(now).padStart(9)}`,
    against("Untouched upgrades", untouched),
    guide === null
      ? `  ${"by the guide's order".padEnd(24)}${"-".padStart(9)}  ${GAPS.guide}`
      : against("by the guide's order", guide),
    ...(kept !== null && Math.abs(now / kept - 1) > MOST_APART
      ? [
          `  LOOK: Minehead Auto itself worked out ${big(kept)} in its newest Minehead Cycle.`,
        ]
      : []),
    spent,
    "The guide's order spends what all levels since the Untouched upgrades cost, also those bought by hand or by the buy mode.",
  ];
};

const opponentLine = ({ opponents, games }: MineheadGain): string => {
  const { before, after } = opponents;
  if (before === null || after === null) {
    return "Opponents beaten: the summaries do not say.";
  }
  const next = OPPONENTS[after]?.name;
  return `Opponents beaten: ${after - before} (from ${before} to ${after}), ${count(games.won, "win")} of Minehead Auto. Next: ${next ?? "none, all are beaten"}.`;
};

const fitLines = ({ fit }: MineheadGain): string[] => {
  const { judged, wins, expectedWins, winsLikely, hpTaken, hpExpected, hpOff } =
    fit;
  return judged === 0
    ? ["No game to hold against the model yet."]
    : [
        `The model against ${count(judged, "game")} with a chance at START`,
        `  wins      ${wins}, and the chances add up to ${expectedWins.toFixed(2)}; so few or fewer come up ${(100 * winsLikely).toFixed(1)}% of the time`,
        `  HP taken  ${hpTaken.toFixed(2)} Opponents' worth, expected ${hpExpected.toFixed(2)}${hpOff === null ? "" : `; ${Math.abs(hpOff).toFixed(1)} standard deviations ${hpOff < 0 ? "below" : "above"}`}`,
        ...(wins > expectedWins
          ? [
              "  More wins than expected prove nothing: the chance at START is a little low.",
            ]
          : []),
      ];
};

const triesLines = ({ games, lost, idleDays }: MineheadGain): string[] => {
  const { started, won, lost: lostGames, other, takenOver } = games;
  const lostFor = (why: MineheadGain["lost"][number]["why"], text: string) => {
    const some = lost.filter((one) => one.why === why);
    return some.length === 0
      ? []
      : [
          `  ${tries(some.reduce((sum, one) => sum + one.tries, 0))} ${text} (seen on ${some.map(({ at }) => dayText(at)).join(", ")})`,
        ];
  };
  return [
    `Games: ${count(started, "try", "tries")} played; ${won} won, ${lostGames} lost, ${other} broken off or not told${takenOver > 0 ? `; ${takenOver} that stood already played to the end` : ""}.`,
    `Daily tries lost at the reset: ${lost.length === 0 ? "none seen" : lost.reduce((sum, one) => sum + one.tries, 0)}.`,
    ...lostFor("failure", "after a Minehead Cycle that did not play them"),
    ...lostFor(
      "off",
      "after one that was done: its playing was switched off, a guess"
    ),
    ...lostFor("away", "after one that was stopped or whose game froze"),
    `Days without a Minehead Cycle: ${idleDays.length === 0 ? "none" : `${idleDays.length} (${idleDays.map(dayText).join(", ")}); their tries are not counted above`}.`,
  ];
};

const NAMES: Record<Verdict["of"], string> = {
  model: "The model, after 30 games",
  buying: "Buying, after 30 days",
  playing: "Playing, after 30 days",
};

const reasonText = (of: Verdict["of"], why: Reason): string => {
  switch (why.kind) {
    case "tooEarly":
      return of === "model"
        ? `${count(why.left, "game")} to go.`
        : `${why.left.toFixed(1)} days to go.`;
    case "wasOff":
      return `${why.days} of the last ${VERDICT_DAYS} days had no Minehead Cycle, more than ${MOST_IDLE_DAYS}. A day on which nothing was due has none either: the log tells.`;
    case "fits":
      return "Neither the wins nor the HP taken are too low for it.";
    case "fewWins":
      return "So few wins come up less than once in 100 times by it: no gain is claimed until the cause is found.";
    case "littleHp":
      return "So little HP taken comes up less than once in 100 times by it: no gain is claimed until the cause is found.";
    case "modelFailed":
      return "Strength comes from the model, which failed: no gain is claimed until the cause is found.";
    case "strengthUnknown":
      return `Strength cannot be compared: ${GAPS[why.gap]}.`;
    case "aboveGuide":
      return `Strength is ${times(why.times)} that of the guide's order.`;
    case "notAboveGuide":
      return `Strength is not above that of the guide's order (${times(why.times)}).`;
    case "noTryLost":
      return `No daily try was seen lost in the last ${VERDICT_DAYS} days.`;
    case "triesLost":
      return `${tries(why.tries)} lost in the last ${VERDICT_DAYS} days while Minehead Auto was on: a fix ticket, unless the log says the game was not there.`;
    case "notPlaying":
      return `${tries(why.tries)} lost in the last ${VERDICT_DAYS} days while it was stopped, its game was frozen or its playing seems switched off.`;
  }
};

export const gainWords = (gain: MineheadGain): string[] => [
  "Minehead Auto against the Untouched upgrades and the guide's order",
  `From ${dayText(gain.from)} to ${dayText(gain.to)}, ${count(gain.cycles.all, "Minehead Cycle")}, ${gain.cycles.notDone} of them not done to the end.`,
  "",
  ...strengthLines(gain),
  "",
  opponentLine(gain),
  ...triesLines(gain),
  "",
  ...fitLines(gain),
  "",
  ...gain.verdicts.flatMap(({ of, result, why }) => [
    `${NAMES[of]}: ${result}`,
    ...why.map((one) => `  ${reasonText(of, one)}`),
  ]),
  "A START or a buy that was not planned does not show here: the log has it.",
];
