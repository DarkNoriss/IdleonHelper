// The Daily Auto on the dashboard (#675, #676): its switch, "run today's now",
// how each step of the Game day goes, and the short entries with their next
// visit. The main process decides all of it.
import { Block } from "@/components/terminal/block";
import { SmBtn } from "@/components/terminal/sm-btn";
import { TermCheckbox } from "@/components/terminal/term-checkbox";
import { TermSelect } from "@/components/terminal/term-select";
import { hoursAndMinutes } from "@/lib/hours-and-minutes";
import type {
  DailyAutoProblem,
  DailyAutoState,
  DailyShortShown,
  DailyStepShown,
  DailyStepState,
} from "@/shared/daily-auto";
import type { NavigationPage } from "../page-ids";

const STATES: Record<DailyStepState, { text: string; tone: string }> = {
  off: { text: "yours", tone: "text-text-muted" },
  waiting: { text: "waiting", tone: "text-text-muted" },
  next: { text: "next", tone: "text-foreground" },
  now: { text: "now", tone: "text-primary" },
  goesOn: { text: "goes on", tone: "text-foreground" },
  done: { text: "done", tone: "text-primary" },
  nothingDue: { text: "done", tone: "text-primary" },
  failed: { text: "failed", tone: "text-destructive" },
  skipped: { text: "skipped", tone: "text-warn" },
};

const SHORT_STATES: Record<
  DailyShortShown["state"],
  { text: string; tone: string }
> = {
  off: { text: "yours", tone: "text-text-muted" },
  next: { text: "next", tone: "text-foreground" },
  now: { text: "now", tone: "text-primary" },
  due: { text: "due", tone: "text-foreground" },
  notDue: { text: "not due", tone: "text-text-muted" },
  notKnown: { text: "not known", tone: "text-text-muted" },
};

/** Minutes. */
const GAPS = [5, 10, 15, 30, 60, 120, 240];

const visitLine = (
  { isOn, shorts, nextVisit, isDayKnown }: DailyAutoState,
  now: number
): string => {
  if (!isOn) {
    return "off: no visit comes by itself";
  }
  if (!shorts.some((one) => one.isOn)) {
    return "no short entry is switched on: no visit comes";
  }
  if (shorts.some(({ state }) => state === "now")) {
    return "a visit is on its way";
  }
  if (!isDayKnown) {
    return "waits until the game has written a new Save";
  }
  if (nextVisit === null) {
    return "next visit: not known yet";
  }
  const { at, names, atMost } = nextVisit;
  const when =
    at === null || at <= now
      ? "as soon as the game is free"
      : `in ${atMost ? "at most" : "about"} ${hoursAndMinutes((at - now) / 1000)}`;
  return `next visit: ${when}, for ${names.join(", ")}`;
};

const PROBLEMS: Record<DailyAutoProblem, string> = {
  "other-app":
    "another app that runs uses the same data folder: it plays the Daily plan, not this one",
  "no-mark":
    "the app cannot tell whether another one uses its data folder: it plays no Daily plan",
  unreadable:
    "what was kept of the Daily Auto could not be read, so it is off and does not know what was played today; turn it on again",
  "not-kept":
    "how the day goes could not be written down; the app tries again, and asks for no step until then",
  "list-silent":
    "for 15 minutes the Due list has not told what is left of the next step, so the Autos look by themselves again; the plan goes on once the list tells",
  "button-late":
    "what was left of the button's plan could not be played in time, so it was dropped; press the button again",
};

const planLine = ({ isOn, plan, isDayKnown }: DailyAutoState): string => {
  switch (plan) {
    case "off":
      return isDayKnown
        ? "off: nothing is played by itself"
        : "off; the steps are those of the last day the app saw";
    case "waitsForSave":
      return "waits until the game has written a new Save; about 5 to 10 minutes after the app start";
    case "playing":
      return isOn
        ? "today's plan is on its way"
        : "plays today's plan once, and stays off";
    case "over":
      return "nothing is left of today; the next plan starts after the daily reset";
  }
};

const whyLines = (step: DailyStepShown, now: number): string[] => [
  ...(step.state === "off" ? ["switched off: yours to do"] : []),
  ...(step.state === "nothingDue" ? [`nothing was due: ${step.why}`] : []),
  ...(step.why !== null && step.state !== "nothingDue" && step.state !== "off"
    ? [step.why]
    : []),
  ...(step.state === "goesOn" && step.againAt !== null
    ? [
        step.againAt <= now
          ? "goes on about now"
          : `goes on in about ${hoursAndMinutes((step.againAt - now) / 1000)}`,
      ]
    : []),
  ...(step.state === "waiting" && step.againAt !== null
    ? [
        step.againAt <= now
          ? "asked for again about now"
          : `asked for again in about ${hoursAndMinutes((step.againAt - now) / 1000)}`,
      ]
    : []),
  ...(step.isTriedAgain ? ["tried once more after the last step"] : []),
];

export type DailyAutoAsks = {
  onOn: (on: boolean) => void;
  onSwitch: (entryId: string, on: boolean) => void;
  onRunNow: () => void;
  onGap: (minutes: number) => void;
  open: (page: NavigationPage) => void;
};

type RowAsks = Pick<DailyAutoAsks, "onSwitch" | "open">;

/** One entry: its switch, how it stands, and its page behind the words. */
const Row = ({
  entry,
  state,
  lines,
  isLocked,
  onSwitch,
  open,
}: {
  entry: Pick<DailyStepShown, "id" | "name" | "page" | "spends" | "isOn">;
  state: { text: string; tone: string };
  lines: readonly string[];
  isLocked: boolean;
} & RowAsks) => (
  <>
    <TermCheckbox
      checked={entry.isOn}
      className="items-start text-[10.5px]"
      disabled={isLocked}
      label={entry.name}
      onChange={(on) => onSwitch(entry.id, on)}
    />
    <span className={state.tone}>{state.text}</span>
    <button
      className="cursor-pointer text-left text-text-dim hover:text-foreground"
      // The table gives it a page id, which its test holds.
      onClick={() => open(entry.page as NavigationPage)}
      type="button"
    >
      {lines.map((line) => (
        <span className="block" key={line}>
          {line}
        </span>
      ))}
      <span className="block text-text-muted">may spend: {entry.spends}</span>
    </button>
  </>
);

const ROW =
  "grid grid-cols-[130px_64px_1fr] gap-2 px-1.5 py-1 font-mono text-[10.5px] leading-[1.5]";

const DailyShortRow = ({
  entry,
  ...rest
}: { entry: DailyShortShown; isLocked: boolean } & RowAsks) => (
  <li
    className={ROW}
    data-daily-short={entry.id}
    data-short-state={entry.state}
  >
    <Row
      entry={entry}
      lines={
        entry.state === "off"
          ? ["switched off: yours to do"]
          : entry.why === null
            ? []
            : [entry.why]
      }
      state={SHORT_STATES[entry.state]}
      {...rest}
    />
  </li>
);

const DailyStepRow = ({
  step,
  now,
  ...rest
}: { step: DailyStepShown; now: number; isLocked: boolean } & RowAsks) => (
  <li className={ROW} data-daily-state={step.state} data-daily-step={step.id}>
    <Row
      entry={step}
      lines={whyLines(step, now)}
      state={STATES[step.state]}
      {...rest}
    />
  </li>
);

export const DailyAutoBlockView = ({
  state,
  isPaused,
  now,
  onOn,
  onSwitch,
  onRunNow,
  onGap,
  open,
}: {
  /** null until the main process has told. */
  state: DailyAutoState | null;
  isPaused: boolean;
  now: number;
} & DailyAutoAsks) => {
  if (state === null) {
    return null;
  }
  const { isOn, problem, plan, canRunNow, steps, shorts, gapMinutes } = state;
  const isLocked = problem === "other-app" || problem === "no-mark";
  const isPlaying = plan !== "off";
  return (
    <Block title="daily auto">
      <div className="mb-1 flex items-center gap-4">
        <TermCheckbox
          checked={isOn}
          disabled={isLocked}
          label="play every day"
          onChange={onOn}
        />
        <SmBtn disabled={!canRunNow} onClick={onRunNow}>
          run today&apos;s now
        </SmBtn>
      </div>
      {problem !== null && (
        <div
          className="mb-1 font-mono text-[10px] text-amber"
          data-daily-problem={problem}
        >
          {PROBLEMS[problem]}
        </div>
      )}
      {!isLocked && (
        <>
          <div
            className="mb-1 font-mono text-[10px] text-text-muted"
            data-daily-plan={plan}
          >
            {steps.some((step) => step.isOn)
              ? planLine(state)
              : "no step is switched on: no plan is played"}
            {isPlaying &&
              isPaused &&
              "; the Queue is paused, so nothing starts until you resume it"}
          </div>
          <ul>
            {steps.map((step) => (
              <DailyStepRow
                isLocked={isLocked}
                key={step.id}
                now={now}
                onSwitch={onSwitch}
                open={open}
                step={step}
              />
            ))}
          </ul>
          <div className="mt-2 mb-1 flex items-center gap-2 font-mono text-[10px] text-text-muted">
            <span className="flex-1" data-daily-visit>
              {visitLine(state, now)}
            </span>
            <span>at least</span>
            <TermSelect
              aria-label="the shortest gap between two visits"
              className="w-[84px]"
              onChange={(minutes) => onGap(Number(minutes))}
              options={[...new Set([...GAPS, gapMinutes])]
                .sort((a, b) => a - b)
                .map((minutes) => ({
                  value: String(minutes),
                  label: `${minutes} min`,
                }))}
              value={String(gapMinutes)}
            />
            <span>between two visits</span>
          </div>
          <ul>
            {shorts.map((entry) => (
              <DailyShortRow
                entry={entry}
                isLocked={isLocked}
                key={entry.id}
                onSwitch={onSwitch}
                open={open}
              />
            ))}
          </ul>
          <div className="mt-1 font-mono text-[10px] text-text-muted">
            turning it on also starts the Autos of the steps that are on, with
            the settings of their pages; each of them waits for its step, then
            goes on by itself. A short entry starts no Auto: it is played while
            its Auto is on
          </div>
        </>
      )}
    </Block>
  );
};
