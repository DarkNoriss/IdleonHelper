// What `scripts/research-gain.ts` prints (#422). It names no character, no
// player and no file.
import {
  FINAL_VERDICT,
  FIRST_VERDICT,
  type FailureLine,
  type GainRow,
  hasPassed,
  type ResearchGain,
  type Verdict,
} from "./gain";
import { OBSERVATIONS } from "./tables";

const twoDigits = (n: number): string => String(n).padStart(2, "0");

/** The day where the player is. */
const dayText = (at: number): string => {
  const date = new Date(at);
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
};
const timeText = (at: number): string => {
  const date = new Date(at);
  return `${dayText(at)} ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
};

const change = (share: number | null): string =>
  share === null
    ? "-"
    : `${share >= 0 ? "+" : "-"}${Math.abs(share * 100).toFixed(1)}%`;

const UNITS = [
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
] as const;
const exp = (value: number): string => {
  const unit = UNITS.find(([size]) => Math.abs(value) >= size);
  return unit === undefined
    ? String(Math.round(value))
    : `${(value / unit[0]).toFixed(2)}${unit[1]}`;
};

const table = (rows: readonly (readonly string[])[]): string[] => {
  const widths = rows[0]!.map((_, column) =>
    Math.max(...rows.map((row) => row[column]!.length))
  );
  return rows.map((row) =>
    row
      .map((cell, column) => cell.padStart(widths[column]!))
      .join("  ")
      .trimEnd()
  );
};

const rowCells = ({
  mark,
  point,
  gain,
  forecast,
  forecastWithFinds,
}: GainRow): string[] => [
  mark === null ? "newest" : String(mark),
  point.hours.toFixed(1),
  exp(point.earned),
  exp(point.untouched),
  change(gain),
  change(forecast),
  change(forecastWithFinds),
  exp(point.rate),
  exp(point.untouchedRate),
];

const lineText = (line: FailureLine): string => {
  switch (line.line) {
    case "formulaOff":
      return `The formula is more than 1% off the screen (${change(line.by)}, ${timeText(line.at)}): no more layout changes until Research Auto is started again.`;
    case "paidOff":
      return `The EXP paid is more than 1% off rate x paid seconds with nothing changed (${change(line.by)}, until ${timeText(line.at)}): a fix ticket, the count goes on.`;
    case "rateBelow":
      return "The rate is still below the untouched one: failed.";
    case "belowForecast":
      return `The total is more than 10% below the Research forecast with the real finds (${change(line.by)}): look for the cause, and do not trust the Research forecast until it is found.`;
    case "totalNotAbove":
      return "The total is not above the untouched one: failed.";
    case "investingDidNotPay":
      return `The total is above the untouched one, but below what "never less than today" would have given (${change(line.neverLess)}): it works, but investing did not pay. A question to the supervisor.`;
  }
};

const RESULTS: Record<Verdict["result"], string> = {
  passed: "passed",
  failed: "FAILED",
  unclear: "not failed, but see below",
  notProven:
    "NOT PROVEN: more than 3 days without a Research Cycle in 30. A day on which nothing was due has none either: the log tells",
};

const verdictLines = ({ verdict, point, result, lines }: Verdict): string[] => [
  `${verdict === "first" ? `First verdict, ${FIRST_VERDICT} paid hours, on the rate` : `Final verdict, ${FINAL_VERDICT} paid hours, on the total`} (Save of ${timeText(point.at)}): ${RESULTS[result]}`,
  ...(lines.length === 0
    ? ["  No line of the failure table applies."]
    : lines.map((line) => `  ${lineText(line)}`)),
];

const nextVerdict = (hours: number): string[] => {
  const next = [FIRST_VERDICT, FINAL_VERDICT].find(
    (mark) => !hasPassed(hours, mark)
  );
  return next === undefined
    ? []
    : [
        `${next === FIRST_VERDICT ? "No verdict yet: the first" : "The final verdict"} comes after ${next} paid hours, in ${Math.max(1, Math.round(next - hours))}.${next === FIRST_VERDICT ? " A lower EXP until then is no failure." : ""}`,
      ];
};

export const gainWords = (gain: ResearchGain): string[] => {
  const { counted, cycles, finds, idleDays, paidShare } = gain;
  const newest = gain.rows.at(-1)!.point;
  const hoursNote = (hours: number, note: string): string[] =>
    hours > 0 ? [`${hours.toFixed(1)} paid hours ${note}`] : [];
  return [
    "Research Auto against the Untouched layout",
    `From the Save of ${timeText(gain.startedAt)} (${gain.fromEarlier ? "an earlier one" : "before the first Research Cycle"}) to that of ${timeText(newest.at)}.`,
    `${cycles.all} Research Cycles, ${cycles.notDone} of them not done to the end.`,
    "",
    ...table([
      [
        "after",
        "paid hours",
        "earned",
        "untouched",
        "gain",
        "forecast",
        "with finds",
        "EXP/h",
        "untouched EXP/h",
      ],
      ...gain.rows.map(rowCells),
    ]),
    "",
    gain.forecastKept
      ? "The Research forecast is the one kept at the start."
      : "No Research forecast was kept for this start, so it is worked out now.",
    `Found, by paid day: ${finds.length === 0 ? "nothing" : finds.map(({ observation, day }) => `${OBSERVATIONS[observation]?.name ?? observation} (day ${day + 1})`).join(", ")}.`,
    `Share of real time paid: ${paidShare === null ? "-" : `${(paidShare * 100).toFixed(0)}%`}.`,
    `Days without a Research Cycle: ${idleDays.length === 0 ? "none" : `${idleDays.length} (${idleDays.map(dayText).join(", ")})`}.`,
    ...hoursNote(
      counted.byClock,
      "come from the game's clock: no Insight EXP tells them."
    ),
    ...hoursNote(
      counted.roughly,
      "are rough: no Save shows when the Insight rate changed, or by what."
    ),
    ...hoursNote(
      counted.guessed,
      "rest on a guessed Additive part: none was measured."
    ),
    ...hoursNote(
      counted.unread,
      "lie before the first rate read on screen or after the last: a new bonus from elsewhere does not show in them."
    ),
    ...(gain.notCounted > 0
      ? [
          `${gain.notCounted} times between two Saves are not counted, for neither side: another character played, or nothing tells the paid time.`,
        ]
      : []),
    "",
    ...gain.verdicts.flatMap(verdictLines),
    ...nextVerdict(newest.hours),
    ...(gain.atOnce.length === 0
      ? ["At any time: no line of the failure table was seen to apply."]
      : ["At any time:", ...gain.atOnce.map((line) => `  ${lineText(line)}`)]),
    `This was checked in ${gain.checked.formula} Research Cycles that moved something, and in ${gain.checked.paid} times between two Saves with nothing changed.`,
    "A roll, buy or Lens move that was not planned does not show here: the log has it.",
  ];
};
