// What `scripts/construction-gain.ts` prints (#523). It names no character, no
// player and no file.
import { BUILDINGS } from "./buildings";
import {
  type ConstructionGain,
  type Filling,
  type FlaggyOf,
  LAST_DAYS,
  LEAST_FLAGGY,
  MODEL_LEVELS,
  MOST_OFF_DAYS,
  type Reason,
  type Verdict,
} from "./gain";
import { MEASURED_FOR } from "./goal";
import { weightsText } from "./goal-words";
import { placeText } from "./place-words";
import { BOARD_PLACES, type Rates, SIDE_FROM } from "./rules";

const twoDigits = (n: number): string => String(n).padStart(2, "0");

/** Where the player is. */
const timeText = (at: number): string => {
  const date = new Date(at);
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())} ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
};

const count = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;
const change = (share: number): string =>
  `${share >= 0 ? "+" : "-"}${Math.abs(share * 100).toFixed(1)}%`;
const small = (share: number | null): string =>
  share === null
    ? "nothing to compare"
    : `${share >= 0 ? "+" : "-"}${Math.abs(share * 100).toFixed(2)}%`;
const times = (n: number): string => `x${n.toFixed(2)}`;
const hoursText = (hours: number): string => `${hours.toFixed(1)} hours`;

const fillingText = (what: Filling): string =>
  what.kind === "building"
    ? (BUILDINGS[what.building]?.name ?? `Building ${what.building}`)
    : `the Cog slot at ${placeText(what.slot < BOARD_PLACES ? what.slot : what.slot - BOARD_PLACES + SIDE_FROM)}`;

const RATE_NAMES: readonly (readonly [keyof Rates, string])[] = [
  ["buildRate", "build rate"],
  ["constructionExp", "Construction EXP"],
  ["flaggyRate", "Flaggy rate"],
];

const FLAGGY_OF: Record<FlaggyOf, string> = {
  measured: `With the Flaggy rate counted fully (${weightsText(MEASURED_FOR)}), the Cog board would give a Flaggy rate`,
  laid: "The Flaggy rate is",
};

const reasonText = (of: Verdict["of"], why: Reason): string => {
  switch (why.kind) {
    case "tooEarly":
      return of === "1,000 Ulti Cogs"
        ? `${count(why.left, "Ulti Cog")} to go.`
        : `${why.left.toFixed(1)} days to go.`;
    case "ratesUnknown":
      return "For too much of the time no summary says the rates.";
    case "wasOff":
      return `Construction Auto was off for ${why.days.toFixed(1)} days of ${LAST_DAYS}, more than ${MOST_OFF_DAYS}. A long time in which nothing was due looks the same here: the log tells.`;
    case "notAbove":
      return `The three rates together are not above the Untouched board (${change(why.together)}).`;
    case "above":
      return `The three rates together are above the Untouched board (${change(why.together)}).`;
    case "fewLevels":
      return `${count(why.levels, "level")} paid, under half of the ${MODEL_LEVELS} of the model, and no salts were short.`;
    case "saltsShort":
      return `${count(why.levels, "level")} paid, under half of the ${MODEL_LEVELS} of the model, but salts were short: the levels are not judged.`;
    case "flaggy":
      return `${FLAGGY_OF[why.of]} ${times(why.times)} the untouched one.`;
    case "askAboutHunt":
      return `${FLAGGY_OF[why.of]} ${times(why.times)} the untouched one, below x${LEAST_FLAGGY}. That is no failure, but a question to the supervisor: does the hunt for Ulti Cogs go on (ADR 0062)?`;
    case "flaggyNotMeasured":
      return "The hunt is not judged: from the 1,000th Ulti Cog on no summary says what a Cog board with the Flaggy rate counted fully would give, and none tells of one laid for it.";
  }
};

export const gainWords = ({
  from,
  to,
  measured,
  check,
  counts,
  verdicts,
}: ConstructionGain): string[] => {
  const { gain, hours, unknownHours, offHours } = measured;
  const [nooby, decent, superb, ulti] = counts.byMaker;
  return [
    "Construction Auto against the Untouched board",
    `From ${timeText(from)} to ${timeText(to)}, ${(hours / 24).toFixed(1)} days, ${count(counts.cycles, "Construction Cycle")}, ${counts.notDone} of them not done to the end.`,
    "",
    ...(gain === null
      ? ["No summary says the rates."]
      : [
          ...RATE_NAMES.map(
            ([rate, name]) => `${name.padEnd(18)}${times(gain.times[rate])}`
          ),
          `${"together".padEnd(18)}${change(gain.together)}  by the weights each Cog board was laid for`,
        ]),
    ...(unknownHours > 0
      ? [`${hoursText(unknownHours)} are left out: no summary says the rates.`]
      : []),
    ...(offHours > 0
      ? [
          `${hoursText(offHours)} without a Construction Cycle where one was to be expected.`,
        ]
      : []),
    "",
    "Progress against rate times time",
    `  Flags ${small(check.off.flags)}, Buildings ${small(check.off.buildings)}; ${count(check.compared, "comparison")}, ${check.leftOut} left out as a rate or level changed or is not known.`,
    ...check.wrong.map(
      ({ what, at, by }) =>
        `  MORE THAN 1% OFF: ${fillingText(what)}, ${change(by)} until ${timeText(at)}`
    ),
    ...check.full.map(
      ({ what, lostHours }) =>
        `  left out, as it was full: ${fillingText(what)}${lostHours === null ? "" : `, ${hoursText(lostHours)} lost`}`
    ),
    "",
    "Counts",
    `  Buildings: ${counts.finished} levels built, ${counts.paid} paid; the model has ${MODEL_LEVELS} in ${LAST_DAYS} days with all salts there. Salts short: ${counts.saltsShort.length === 0 ? "none" : counts.saltsShort.join(", ")}. Full ones held Trimmed slots for ${hoursText(counts.fullHeldHours)}.`,
    `  Cog slots opened: ${counts.slotsOpened}.`,
    `  Cogs collected: ${counts.jewelCogs} Jewel, ${nooby} Nooby, ${decent} Decent, ${superb} Superb, ${ulti} Ulti${counts.unknownCogs > 0 ? `, ${counts.unknownCogs} Jewel or Ulti Cogs not told apart` : ""}. Trashed: ${counts.trashed}.`,
    `  Drags: ${counts.drags}, and ${counts.lostDrags} lost. Totals more than 1% off the rules: ${count(counts.formulaOff, "time")}.`,
    "",
    ...verdicts.flatMap(({ of, result, why }) => [
      `${of}: ${result}`,
      ...why.map((one) => `  ${reasonText(of, one)}`),
    ]),
  ];
};
