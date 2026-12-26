// What of Construction is due, by the rule that its Auto and its page share.
import { parseConstructionSave } from "../../parsers/construction-save";
import { trimmedSlotsSeen } from "../../shared/construction/buildings";
import {
  lockedCogSlots,
  openingHours,
} from "../../shared/construction/cog-slots";
import {
  CONSTRUCTION_JOBS,
  type ConstructionJob,
  comingUp,
  type DuePlan,
  decideDue,
  dueSave,
  type LaterEvent,
  type Verdict,
  withJewelCogsSeen,
} from "../../shared/construction/due";
import { dueWords, laterText } from "../../shared/construction/due-words";
import { planCogs } from "../../shared/construction/plan";
import { constructionCogs, layCogs } from "../../shared/construction/rules";
import {
  type ConstructionSettings,
  isJewelCogsOnly,
  settingsOf,
} from "../../shared/construction/settings";
import {
  type DueFacts,
  type DuePart,
  type DueTime,
  type EntryPlan,
  oncePerSave,
  type Told,
} from "./entry";

const settingsNow = ({ auto }: DueFacts): ConstructionSettings =>
  settingsOf(auto.args?.[1] as Partial<ConstructionSettings> | undefined);

const parsed = oncePerSave(({ save }) => parseConstructionSave(save));

const savedNow = oncePerSave((facts) => {
  const save = parsed(facts);
  if (save === null) {
    return null;
  }
  const due = dueSave(save, facts.receivedAt, {
    trimmedSlots: trimmedSlotsSeen(save, facts.state.constructionTrimmedSlots),
  });
  return withJewelCogsSeen(due, facts.state.constructionJewelCogs);
});

const LABELS: Record<ConstructionJob, string> = {
  buildings: "Buildings",
  flags: "Flags",
  trash: "Surplus Cogs",
  board: "Cog board",
  collect: "New Cogs",
};

const kinds = ({ why }: Verdict): string[] => why.map(({ kind }) => kind);

const partOf = (
  verdict: Verdict,
  part: Pick<DuePart, "label" | "does" | "partlyBy">,
  resetAt: number | null
): DuePart => ({
  ...part,
  ...dueWords(verdict),
  isOff: kinds(verdict).includes("off"),
  until: kinds(verdict).includes("noJewelLeft") ? resetAt : null,
  waitsForPlan: kinds(verdict).includes("planning"),
});

const timeOf = (event: LaterEvent): DueTime => ({
  at: event.at,
  what: laterText(event),
  atMost: event.kind !== "reset" && event.atMost,
  byRate: event.kind !== "reset",
});

/** Which of what comes makes a job due. */
const BRINGS: Record<LaterEvent["kind"], ConstructionJob> = {
  building: "buildings",
  cogSlot: "flags",
  reset: "collect",
};

const told = (
  facts: DueFacts,
  jobs: readonly ConstructionJob[],
  { isJewelEntry, plan }: { isJewelEntry: boolean; plan: DuePlan }
): Told | null => {
  const save = savedNow(facts);
  if (save === null) {
    return null;
  }
  const { now, auto, state } = facts;
  const settings = settingsNow(facts);
  const { switches } = settings;
  const jewelCogsOnly = isJewelCogsOnly(settings);
  const verdicts = decideDue({
    save,
    plan,
    now,
    switches,
    jewelCogsOnly: isJewelEntry || jewelCogsOnly,
    // As the page has it: by its Queue item.
    isHunting: auto.otherModes.includes("hunt"),
    holds: {
      board:
        auto.isOn && state.constructionAuto?.formulaOff != null
          ? "formulaOff"
          : null,
    },
  });
  return {
    parts: jobs.map((job) =>
      partOf(
        verdicts[job],
        isJewelEntry
          ? { label: "Jewel Cogs", does: ["jewelCogs", "collect"] }
          : {
              label: LABELS[job],
              does:
                job === "collect" && jewelCogsOnly ? [job, "jewelCogs"] : [job],
              partlyBy:
                job === "collect" && !jewelCogsOnly ? ["jewelCogs"] : [],
            },
        save.resetAt
      )
    ),
    next:
      save.open === false
        ? []
        : comingUp({ save, plan, now })
            .filter(
              ({ kind }) =>
                jobs.includes(BRINGS[kind]) && switches[BRINGS[kind]]
            )
            .map(timeOf),
  };
};

/** A short entry's part of it. None of the three needs a plan; the next Cog
 *  slot is then by today's Flaggy rate. */
export const constructionPart =
  (job: "buildings" | "flags" | "jewelCogs") =>
  (facts: DueFacts): Told | null =>
    told(facts, [job === "jewelCogs" ? "collect" : job], {
      isJewelEntry: job === "jewelCogs",
      plan: "failed",
    });

export const constructionDue = (facts: DueFacts): Told | null =>
  told(facts, CONSTRUCTION_JOBS, {
    isJewelEntry: false,
    plan: facts.plan as DuePlan,
  });

/** The Cog board's: 5 to 10 seconds. */
export const constructionPlan: EntryPlan = {
  key: (facts) => {
    const { goal, switches } = settingsNow(facts);
    return parsed(facts) === null
      ? null
      : JSON.stringify([goal, switches.flags]);
  },
  make: (facts): DuePlan => {
    const save = parsed(facts)!;
    const { goal, switches } = settingsNow(facts);
    const account = constructionCogs(save);
    const { drags, gain, used, layout } = planCogs(save, goal, {
      account,
      flagsStay: !switches.flags,
    });
    return {
      drags: drags.length,
      gain,
      used,
      hours: openingHours(
        lockedCogSlots(save),
        layCogs(account, layout).flagRate
      ),
    };
  },
};
