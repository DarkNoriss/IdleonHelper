// Research Cycles as a made-up game leaves them, for the tests of the gain
// (#422): each day one Save, the moves half an hour later, and the rest of the
// day with the new layout.
import type { ResearchCycleSummary } from "../cycle-summary";
import { planLenses } from "../lens-plan";
import {
  expPerHour,
  lensSum,
  type OutsideMultiplier,
  playForward,
  type ResearchAccount,
  type ResearchBonuses,
} from "../rules";
import { KNOWN, MULTIPLIER } from "./known-account";

/** Noon where the machine is, the day after the Sample Save was written. */
export const START = new Date(2026, 11, 23, 12).getTime();
export const HOUR_MS = 60 * 60_000;
const MOVED_AFTER = 0.5;

type Day = { account: ResearchAccount; day: number };

export const cycleOf = (
  account: ResearchAccount,
  start: number,
  more: Partial<ResearchCycleSummary> = {}
): ResearchCycleSummary => ({
  start,
  end: start + 60_000,
  rollsUsed: 0,
  found: [],
  bought: [],
  lensesMoved: 0,
  shapesMoved: 0,
  rateBefore: expPerHour(account, MULTIPLIER).value,
  rateAfter: expPerHour(account, MULTIPLIER).value,
  ended: "done",
  why: null,
  saved: { character: 2, clock: start / 1000, account },
  shapes: [],
  rollsLeft: null,
  multiplier: expPerHour(account, MULTIPLIER).value / lensSum(account).value,
  outside: MULTIPLIER,
  paid: null,
  isLocked: null,
  investment: null,
  ...more,
});

export const byResearchAuto = ({ account }: Day): ResearchAccount => ({
  ...account,
  lenses: planLenses({ account, multiplier: MULTIPLIER }).invest.lenses,
});

export type PlayedCycles = {
  cycles: ResearchCycleSummary[];
  /** Research EXP the game really paid. */
  earned: number;
};

/** `days` Research Cycles 24 paid hours apart, and the one that ends them. */
export const playCycles = (
  days: number,
  {
    from = KNOWN,
    moves = ({ account }) => account,
    /** Real hours a paid one takes. */
    realHours = 1,
    /** The multiplier from outside, by paid hour. */
    outsideAt = () => MULTIPLIER,
    /** Other bonuses the game gives, from half an hour into a day. */
    bonusesOn = () => ({}),
  }: {
    from?: ResearchAccount;
    moves?: (day: Day) => ResearchAccount;
    realHours?: number;
    outsideAt?: (hour: number) => OutsideMultiplier;
    bonusesOn?: (day: number) => ResearchBonuses;
  } = {}
): PlayedCycles => {
  let account = from;
  let earned = 0;
  const play = (begin: number, to: number): void => {
    // In quarters of an hour, so that a bonus can come at any of them.
    for (let hour = begin; hour < to; hour += 0.25) {
      const { value } = playForward(account, outsideAt(hour), 0.25);
      ({ account } = value);
      earned += value.earned;
    }
  };
  const cycles: ResearchCycleSummary[] = [];
  for (let day = 0; day <= days; day++) {
    const hour = day * 24;
    const outside = outsideAt(hour);
    const saved = account;
    const moved = day === days ? account : moves({ account, day });
    const rateBefore = expPerHour(saved, outside).value;
    const rateAfter = expPerHour(moved, outside).value;
    cycles.push(
      cycleOf(saved, START + hour * realHours * HOUR_MS, {
        rateBefore,
        rateAfter,
        multiplier: rateAfter / lensSum(moved).value,
        outside,
      })
    );
    if (day < days) {
      play(hour, hour + MOVED_AFTER);
      // The plan was made for the Save, and is carried out later.
      account = {
        ...account,
        squares: moved.squares,
        lenses: moved.lenses,
        bonuses: { ...from.bonuses, ...bonusesOn(day) },
      };
      account = {
        ...account,
        observations: account.observations.map((observation, o) => ({
          ...observation,
          found: moved.observations[o]!.found,
        })),
      };
      play(hour + MOVED_AFTER, hour + 24);
    }
  }
  return { cycles, earned };
};
