// What of Research is due, by the rule that its Auto and its page share.
import { parseResearch } from "../../parsers/research";
import { parseWhereabouts } from "../../parsers/whereabouts";
import {
  ALL_JOBS,
  type DuePlan,
  type ResearchJob,
  type ResearchSwitches,
  type Verdict,
} from "../../shared/research/due";
import {
  type AutoNow,
  planAskOf,
  researchDueNow,
  savedResearch,
  seenNow,
} from "../../shared/research/due-now";
import { dueWords } from "../../shared/research/due-words";
import { type PlanJobInput, planJob } from "../../shared/research/plan";
import {
  type DueFacts,
  type DuePart,
  type DueTime,
  type EntryPlan,
  oncePerSave,
  type Told,
} from "./entry";

const JOBS: readonly [ResearchJob, string][] = [
  ["observations", "Observations"],
  ["buy", "Grid squares"],
  ["lenses", "Lenses"],
  ["shapes", "Grid shapes"],
];

const savedNow = oncePerSave(({ save, receivedAt }) => {
  const research = parseResearch(save);
  return research === null
    ? null
    : savedResearch(research, parseWhereabouts(save), receivedAt);
});

const autoNow = ({ auto, state }: DueFacts): AutoNow => ({
  switches: {
    ...ALL_JOBS,
    ...(auto.args?.[1] as Partial<ResearchSwitches> | undefined),
  },
  isOn: auto.isOn,
  state: state.researchAuto,
  hidden: state.researchHiddenPoints,
});

/** Whether the daily reset ends it: that brings new Observation rolls, also
 *  when the last Run found nothing to do with the old ones. */
const isForTheDay = (job: ResearchJob, { why }: Verdict): boolean =>
  why.kind === "noRoll" ||
  why.kind === "outOfView" ||
  (why.kind === "settled" && job === "observations");

const partOf = (
  [job, label]: (typeof JOBS)[number],
  verdict: Verdict,
  resetAt: number | null
): DuePart => ({
  label,
  does: [job],
  ...dueWords(verdict),
  isOff: verdict.why.kind === "off",
  until: isForTheDay(job, verdict) ? resetAt : null,
  waitsForPlan: verdict.why.kind === "planning",
});

export const researchDue = (facts: DueFacts): Told | null => {
  const saved = savedNow(facts);
  if (saved === null) {
    return null;
  }
  const { now, state, plan } = facts;
  const verdicts = researchDueNow(
    saved,
    plan as DuePlan,
    seenNow(saved, state.researchTrip, now),
    autoNow(facts),
    now
  );
  const resetAt =
    saved.secondsToReset === null
      ? null
      : facts.receivedAt + saved.secondsToReset * 1000;
  const next: DueTime[] = JOBS.flatMap(([job, label]) => {
    const { due, why } = verdicts[job];
    // After the reset, only a newer Save tells.
    const isOver =
      resetAt !== null && isForTheDay(job, verdicts[job]) && now >= resetAt;
    return due === false &&
      !isOver &&
      "until" in why &&
      Number.isFinite(why.until)
      ? [
          {
            at: why.until,
            what: `${label} are looked at again`,
            atMost: true,
            byRate: false,
          },
        ]
      : [];
  });
  if (resetAt !== null && isForTheDay("observations", verdicts.observations)) {
    next.push({
      at: resetAt,
      what: "new Observation rolls, at the daily reset",
      atMost: false,
      byRate: false,
    });
  }
  return {
    parts: JOBS.map((job) => partOf(job, verdicts[job[0]], resetAt)),
    next,
  };
};

const askNow = (facts: DueFacts): PlanJobInput | null => {
  const saved = savedNow(facts);
  return (
    saved &&
    planAskOf(saved, autoNow(facts), {
      rate: facts.state.researchRate,
      additive: facts.state.researchAdditive,
    })
  );
};

export const researchPlan: EntryPlan = {
  key: (facts) => {
    const ask = askNow(facts);
    return ask && JSON.stringify(ask);
  },
  make: (facts): DuePlan => {
    const { invest, shapes, buys } = planJob(askNow(facts)!);
    return {
      invest: { moves: invest.moves },
      shapes: { moves: shapes.moves },
      buys: { buys: buys.buys, passedOver: buys.passedOver },
    };
  },
};
