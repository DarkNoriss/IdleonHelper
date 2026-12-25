// The plan for the Cog board in words.
import { isMaker, makerAt } from "@/shared/construction/cog-moves";
import { type CogBoardGoal, WITHIN_DAYS } from "@/shared/construction/goal";
import { weightsText } from "@/shared/construction/goal-words";
import { placeText } from "@/shared/construction/place-words";
import {
  BOARD_PLACES,
  EMPTY,
  type Rates,
  SIDE_FROM,
  SPARE_FROM,
} from "@/shared/construction/rules";
import { characterName, cogAt, cogName } from "./cog-words";
import type { ConstructionGlance, LaidBoard } from "./glance";
import type { BoardPlan } from "./plan-job";
import type { BoardPlanState } from "./use-board-plan";
import { and, count, percent, RATE_NAMES, timesText } from "./words";

export const NO_PLAN = {
  unavailable:
    "The Cog board cannot be planned: the part of the app that works it out did not start",
  failed: "The Cog board could not be planned",
} as const;

/** The plan when it moves a Cog; null else. */
export const newBoard = (state: BoardPlanState): BoardPlan | null =>
  state.kind === "ready" && state.plan.drags.length > 0 ? state.plan : null;

/** The glance with the times to open that the plan gives. */
export const withPlannedHours = (
  glance: ConstructionGlance,
  { hours }: BoardPlan
): ConstructionGlance => ({
  ...glance,
  locks: glance.locks.map((lock) => ({
    ...lock,
    hours: hours.get(lock.slot) ?? null,
  })),
});

export const GOALS: readonly {
  goal: CogBoardGoal;
  name: string;
  words: string;
}[] = [
  {
    goal: "auto",
    name: "Auto",
    words:
      "the build rate counts most, then Construction EXP. The Flaggy rate counts as much as EXP while the next Cog slot can open within a year, next to nothing while it cannot, and nothing when none is locked",
  },
  {
    goal: "flags",
    name: "Flags first",
    words:
      "the Flaggy rate counts most, build rate and Construction EXP a little",
  },
  {
    goal: "build",
    name: "build rate",
    words: "the build rate counts most, Construction EXP a little",
  },
  {
    goal: "exp",
    name: "EXP",
    words: "Construction EXP counts most, the build rate a little",
  },
];

/** What Auto weighs now, and why; "" for another goal or without a plan. */
export const autoWeightsText = (
  goal: CogBoardGoal,
  state: BoardPlanState
): string => {
  if (goal !== "auto" || state.kind !== "ready") {
    return "";
  }
  const { weights, measured } = state.plan;
  const next = measured?.next ?? null;
  // Rounded up, as 365.2 days are more than 365.
  const days = next === null ? "" : count(Math.ceil(next.days), "day");
  const why =
    measured === null
      ? "no Cog slot is left for a Flag to open"
      : next === null
        ? "no Flag fills a Cog slot that is still to open"
        : next.days <= WITHIN_DAYS
          ? `the next Cog slot opens in ${days}, within ${WITHIN_DAYS}`
          : `even on a Cog board with the Flaggy rate counted fully, the next Cog slot would be ${days} away, more than ${WITHIN_DAYS}`;
  return `${weightsText(weights)}: ${why}`;
};

const RATES: readonly (keyof Rates)[] = [
  "buildRate",
  "constructionExp",
  "flaggyRate",
];

/** What a plan's gain is worth. Below 1% the search found nothing: the drags
 *  are only those that seat the characters (ADR 0066). */
const gainText = (gain: number): string => {
  const size = percent(Math.abs(gain) * 100);
  if (size === percent(0)) {
    return "as good as now for the Cog board goal";
  }
  return gain < 0
    ? `${size} worse for the Cog board goal, as the characters go where they belong`
    : `${size} better for the Cog board goal`;
};

/** What the Cog board row says of the plan; null while there is none. */
export const boardPlanText = (
  state: BoardPlanState
): { now: string; more: string } | null => {
  if (state.kind !== "ready") {
    return null;
  }
  const { drags, gain, now, planned } = state.plan;
  if (drags.length === 0) {
    return {
      now: "The Cog board is good as it is",
      more: "the best plan found gains less than 1% for the Cog board goal",
    };
  }
  const rates = RATES.flatMap((rate) => {
    const times = timesText(now[rate], planned[rate]);
    return times === "" ? [] : [`${RATE_NAMES[rate]} ${times}`];
  });
  return {
    now: `${count(drags.length, "drag lays", "drags lay")} ${gain < 0.01 ? "the Cog board with every character in its place" : "a better Cog board"}`,
    more: [...rates, gainText(gain)].join(" · "),
  };
};

/** Which Cogs the plan brings where, counted. */
export const movesText = (
  { cogs }: ConstructionGlance,
  { after }: BoardPlan
): string => {
  const moved = after.layout.flatMap((id, place) =>
    id !== EMPTY && id !== place ? [{ cog: cogs.cogs[id]!, id, place }] : []
  );
  const isOff = (place: number) => place < SPARE_FROM || place >= SIDE_FROM;
  const number = (which: (one: (typeof moved)[number]) => boolean) =>
    moved.filter(which).length;
  const small = number(({ cog, place }) => !!cog.small && isOff(place));
  const from = number(({ id, place }) => isMaker(id) && place < BOARD_PLACES);
  const back = number(({ id, place }) => !isMaker(id) && isMaker(place));
  const up = number(
    ({ id, place }) =>
      isMaker(id) && isMaker(place) && makerAt(id) !== makerAt(place)
  );
  const onBoard = number(
    ({ id, place }) => place < BOARD_PLACES && !isMaker(id)
  );
  return and(
    [
      small > 0 ? `${count(small, "Small cog")} to the Side columns` : "",
      from > 0 ? `${count(from, "character")} from the makers` : "",
      back > 0 ? `${count(back, "character")} to the makers` : "",
      up > 0 ? `${count(up, "character")} to a better maker` : "",
      onBoard > 0
        ? `${count(onBoard, "other Cog")} to new places on the Cog board`
        : "",
    ].filter((part) => part !== "")
  );
};

/** The characters that stay for want of room; "" for none. */
export const stayingText = (
  { cogs }: ConstructionGlance,
  { staying }: BoardPlan
): string =>
  staying.length === 0
    ? ""
    : `${and(staying.map((id) => characterName(cogs.cogs[id]!)))} ${staying.length === 1 ? "stays where it is" : "stay where they are"}: no Spare place is known to be free to go through`;

/** What the plan does to a place; "" where nothing changes. */
export const changeText = (
  glance: ConstructionGlance,
  after: LaidBoard,
  place: number
): string => {
  const { today } = glance;
  const [before, then] = [today.layout[place]!, after.layout[place]!];
  if (before === then) {
    return "";
  }
  const left = cogAt(glance, today, place);
  return [
    then === EMPTY ? "" : `It comes from ${placeText(then)}.`,
    left === null
      ? "The place is empty today."
      : `Today there is: ${cogName(left)}. It goes to ${placeText(after.layout.indexOf(before))}.`,
  ]
    .filter((part) => part !== "")
    .join(" ");
};
