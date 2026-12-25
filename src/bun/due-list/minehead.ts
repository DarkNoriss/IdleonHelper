// What of Minehead is due, by the rule that its Auto and its page share.
import {
  activeCharacterIndex,
  researchOfCharacters,
} from "../../parsers/characters";
import { parseMinehead } from "../../parsers/minehead";
import { openSave } from "../../parsers/save-values";
import { parseWhereabouts } from "../../parsers/whereabouts";
import type { BuyPlanInput } from "../../shared/minehead/buy-plan";
import {
  ALL_JOBS,
  type DuePlan,
  decideDue,
  dueSaveOf,
  type MineheadJob,
  type MineheadSwitches,
  nextResetAt,
  type Verdict,
} from "../../shared/minehead/due";
import { dueWords } from "../../shared/minehead/due-words";
import { planInputOf, upgradesOf } from "../../shared/minehead/plan-input";
import { answerMinehead } from "../../shared/minehead/planning";
import { mineCurrencyPerHourWith } from "../../shared/minehead/rules";
import { OPPONENTS } from "../../shared/minehead/tables";
import {
  type DueFacts,
  type DuePart,
  type EntryPlan,
  oncePerSave,
  type Told,
} from "./entry";

const JOBS: readonly [MineheadJob, string][] = [
  ["finish", "Unfinished game"],
  ["buy", "Minehead upgrades"],
  ["play", "Daily tries"],
];

const parsed = oncePerSave(({ save }) => parseMinehead(save));

const switchesNow = ({ auto }: DueFacts): MineheadSwitches => ({
  ...ALL_JOBS,
  ...(auto.args?.[1] as Partial<MineheadSwitches> | undefined),
});

/** "Not due" that the daily reset ends. */
const FOR_THE_DAY: ReadonlySet<string> = new Set([
  "noTry",
  "waitsForTries",
  "boughtToday",
  "unread",
]);
/** Nothing comes due by the clock then. */
const SHUT: ReadonlySet<string> = new Set([
  "off",
  "notOpen",
  "allBeaten",
  "staysPut",
]);

export const mineheadDue = (facts: DueFacts): Told | null => {
  const minehead = parsed(facts);
  if (minehead === null) {
    return null;
  }
  const { now, state } = facts;
  const save = dueSaveOf(
    minehead,
    parseWhereabouts(facts.save),
    facts.receivedAt
  );
  const verdicts = decideDue({
    save,
    remembered: state.minehead,
    plan: facts.plan as DuePlan,
    now,
    switches: switchesNow(facts),
  });
  const resetAt = nextResetAt(save, now);
  const isOldDay = verdicts.play.why.kind === "oldTries";
  const untilOf = ({ why: { kind } }: Verdict): number | null =>
    // The tries known are of a day that is over.
    isOldDay && (kind === "oldTries" || kind === "waitsForTries")
      ? now
      : FOR_THE_DAY.has(kind)
        ? resetAt
        : null;
  return {
    parts: JOBS.map(
      ([job, label]): DuePart => ({
        label,
        does: [job],
        ...dueWords(verdicts[job]),
        isOff: verdicts[job].why.kind === "off",
        // Whether a game stands is in no Save.
        fromMemory: job === "finish",
        until: untilOf(verdicts[job]),
        waitsForPlan: verdicts[job].why.kind === "planning",
      })
    ),
    next:
      resetAt === null ||
      (SHUT.has(verdicts.play.why.kind) && SHUT.has(verdicts.buy.why.kind))
        ? []
        : [
            {
              at: resetAt,
              what: "the daily reset",
              atMost: false,
              byRate: false,
            },
          ],
  };
};

/** What the buys are planned with. Only with playing switched off is buying
 *  alone a reason to come, and does the plan decide anything. */
const askNow = (facts: DueFacts): BuyPlanInput | null => {
  const save = parsed(facts);
  const root = openSave(facts.save)?.root;
  if (save === null || !root || save.open === false) {
    return null;
  }
  const active = activeCharacterIndex(root);
  const { opponentsBeaten } = save;
  const asked = planInputOf(
    save,
    opponentsBeaten === null || opponentsBeaten >= OPPONENTS.length
      ? null
      : opponentsBeaten,
    researchOfCharacters(root).find(({ character }) => character === active)
      ?.level ?? null
  );
  if (asked.kind === "missing") {
    return null;
  }
  const { measured } = facts.state.minehead;
  return {
    ...asked.input,
    currencyPerHour:
      measured === null || measured.currencyPerHour === null
        ? null
        : mineCurrencyPerHourWith(
            measured.currencyPerHour,
            measured.account,
            upgradesOf(save)
          ),
    ...(measured !== null &&
      measured.serverCost !== null && {
        costServerValue: measured.serverCost,
      }),
  };
};

export const mineheadPlan: EntryPlan = {
  key: (facts) => {
    const ask = askNow(facts);
    return ask && JSON.stringify(ask);
  },
  make: (facts): DuePlan => {
    const plan = answerMinehead({ job: "buys", input: askNow(facts)! });
    return plan === null
      ? "failed"
      : { buys: plan.buys, savingFor: plan.savingFor };
  },
};
