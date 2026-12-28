// The open Research screen against what is known of the account (#411, #415,
// #420): nothing moves and nothing is bought before the two agree, or a newer
// Save says where everything is.

import {
  agrees,
  insightRate,
  MOST_DIGITS,
  panelSum,
  totalRate,
} from "../../../../shared/research/lens-job";
import { lensSum, owned } from "../../../../shared/research/rules";
import { OBSERVATIONS } from "../../../../shared/research/tables";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { Lens } from "../../../../types/research";
import type { Game } from "../../../game/game";
import type { AwayLog } from "../../_shared/away/away";
import type { KeepFrame } from "../../_shared/frame-keeper";
import { SAVE_TRAVEL_MS } from "../../_shared/save-age";
import { readRate } from "./lens-player";
import type { Memories, ResearchNow } from "./research-now";
import { readLevel, readPoints } from "./research-screen";

/** The total rate on screen; "short" from 1e9 up, which the game writes in
 *  too few digits to go by. */
export type Total = number | "short";

const digits = (value: number): string =>
  Math.round(value).toLocaleString("en-US");

/** The screen and the rules give two rates for one layout, too far apart. */
export type FormulaOff = { predicted: number; read: number };

/** From here on no layout is worth trusting (#372). */
const MOST_OFF = 0.01;

export const formulaOff = (
  predicted: number | null,
  read: Total
): FormulaOff | null =>
  predicted !== null &&
  predicted > 0 &&
  read !== "short" &&
  Math.abs(read / predicted - 1) > MOST_OFF
    ? { predicted, read }
    : null;

/** The screen contradicts what a job goes by, also after a newer Save: only a
 *  change of the Save makes it worth another try. */
export class ScreenDisagrees extends Error {}

export type ResearchCheck = ReturnType<typeof createResearchCheck>;

export const createResearchCheck = (
  deps: {
    game: Game;
    log: AwayLog;
    wait: (ms: number) => Promise<void>;
    now: () => number;
    memories: Memories;
    keepFrame: KeepFrame;
  },
  research: ResearchNow,
  {
    reopen,
    nothingDone,
  }: {
    /** Opens the Research screen anew. */
    reopen: () => Promise<void>;
    /** Ends the sentence that says what did not happen. */
    nothingDone: string;
  }
) => {
  const { game, log, now, memories } = deps;
  const { character } = research;
  const startedAt = now();

  /** Every place a Lens is known to lie at: the Save can be older than the last
   *  drag. */
  const lying = (): Lens[] => [
    ...research.lenses().lenses,
    ...research.saved().lenses,
  ];

  const readTotal = async (expected: number | null): Promise<Total> => {
    const { value, short } = await readRate(
      deps,
      { line: "total", observation: null },
      expected,
      lying()
    );
    if (value === null && !short) {
      await deps.keepFrame("total-rate");
      throw new Error("the total rate on the Research screen does not read");
    }
    return value ?? "short";
  };

  /** Waits for a newer Save with the Research screen open, and opens it anew.
   *  The game counts the Insight levels and the finds only then: one gained
   *  since is in the Save and not in the rate (seen live, #415). */
  const newerSave = async (after: number): Promise<boolean> => {
    if (!(await research.newer(after, CLOUD_WRITE_INTERVAL_MS))) {
      return false;
    }
    await reopen();
    return true;
  };

  /** Whether every Observation with an Optical Monocle earns its Insight:
   *  Monocles do not touch the total rate. */
  const isInsightAsKnown = async (multiplier: number): Promise<boolean> => {
    const account = research.account();
    const studied = new Set(
      account.lenses.flatMap(({ kind, observation }) =>
        kind === "opticalMonocle" && observation !== null ? [observation] : []
      )
    );
    let agree = true;
    for (const observation of studied) {
      const predicted = insightRate(account, multiplier, observation);
      if (predicted >= MOST_DIGITS) {
        continue;
      }
      const { value } = await readRate(
        deps,
        { line: "insight", observation },
        predicted,
        lying()
      );
      if (value === null || !agrees(value, predicted)) {
        agree = false;
        await deps.keepFrame("insight-rate");
        log(
          "warn",
          `the Insight rate of ${OBSERVATIONS[observation]!.name}: predicted ${digits(predicted)}, read ${value === null ? "no number" : digits(value)}`
        );
      }
    }
    return agree;
  };

  /** Whether the screen shows the account as it is known; one warning line for
   *  each difference. */
  const isAsKnown = async (
    withPanels: boolean
  ): Promise<{ total: Total; levelAgrees: boolean; allAgree: boolean }> => {
    const account = research.account();
    const level = await readLevel(game);
    const levelAgrees = level === null || level === account.level;
    if (level !== account.level) {
      await deps.keepFrame("level");
    }
    if (level === null) {
      log("warn", "the Research level on screen does not read");
    } else if (!levelAgrees) {
      log(
        "warn",
        `the Research level: predicted ${account.level}, read ${level}`
      );
    }
    const { value, missing } = owned(account);
    const points = await readPoints(game);
    const hidden = missing.length > 0 ? memories.buys.hidden(character) : 0;
    const least = value.pointsLeft + (hidden ?? 0);
    const pointsAgree = points === null || hidden === null || points === least;
    if (points === null || !pointsAgree) {
      await deps.keepFrame("points");
    }
    if (points === null) {
      log("warn", "the Research Points left on screen do not read");
    } else if (!pointsAgree) {
      log(
        "warn",
        `the Research Points left: predicted ${least}, read ${points}`
      );
    }
    if (points !== null && levelAgrees && missing.length > 0) {
      memories.buys.sawPoints(character, account, points);
    }
    const multiplier = memories.lenses.multiplier(character, account);
    const predicted =
      multiplier === null ? null : totalRate(account, multiplier);
    const total = await readTotal(predicted);
    const rateAgrees =
      total !== "short" && predicted !== null && agrees(total, predicted);
    if (total === "short") {
      log(
        "info",
        "the total rate is 1e9 or more: too short on screen to check by"
      );
    } else if (predicted === null) {
      log(
        "info",
        `the total rate reads ${digits(total)}, and no earlier Run says what it should be: ${memories.lenses.whyNoRate(character)}`
      );
    } else if (!rateAgrees) {
      await deps.keepFrame("total-rate");
      log(
        "warn",
        `the total rate: predicted ${digits(predicted)}, read ${digits(total)}`
      );
    }
    const panelsAgree =
      !withPanels ||
      multiplier === null ||
      !rateAgrees ||
      (await isInsightAsKnown(multiplier));
    return {
      total,
      levelAgrees,
      allAgree: levelAgrees && pointsAgree && rateAgrees && panelsAgree,
    };
  };

  /** Keeps a rate read with everything where it is now; the multiplier it
   *  shows, null when it is too short. */
  const takeRate = (total: Total): number | null => {
    memories.shapes.looks(character, now(), total === "short");
    if (total === "short") {
      return null;
    }
    const account = research.account();
    memories.lenses.readRate(character, account, total, now());
    const sum = lensSum(account).value;
    return sum > 0 && total > 0 ? total / sum : null;
  };

  /** With the total too short to use, the multiplier by the highest rate of
   *  one Observation that is still written in full. */
  const multiplierOfPanel = async (): Promise<number | null> => {
    const account = research.account();
    const panels = account.observations
      .map((_, observation) => ({
        observation,
        sum: panelSum(account, observation),
      }))
      .filter(({ sum }) => sum > 0)
      .sort((a, b) => b.sum - a.sum);
    for (const { observation, sum } of panels) {
      const { value } = await readRate(
        deps,
        { line: "research", observation },
        null,
        lying()
      );
      if (value !== null && value > 0) {
        return value / sum;
      }
    }
    return null;
  };

  return {
    readTotal,
    newerSave,
    takeRate,
    multiplierOfPanel,
    /** Makes sure where everything is: the total rate, and whether it took a
     *  newer Save. Throws when none came. */
    makeSure: async ({
      withPanels,
    }: {
      /** Read the panel of every Optical Monocle too. */
      withPanels: boolean;
    }): Promise<{ total: Total; waited: boolean }> => {
      const seen = await isAsKnown(withPanels);
      const isWaiting = withPanels && research.lensesWaiting() > 0;
      const isSure = research.isSure();
      if (!isSure) {
        log("info", "the last Run ended in the middle of a move");
      }
      if (isWaiting) {
        log("info", "the account has earned a Lens the Save does not show");
      }
      if (seen.allAgree && isSure && !isWaiting) {
        return { total: seen.total, waited: false };
      }
      log(
        "info",
        "wait for a newer Save, at most 5 minutes: nothing moves before it"
      );
      // A Lens gets its kind when the screen opens, not when the Run starts.
      const changedAt = isWaiting ? now() : startedAt;
      const after = Math.max(changedAt + SAVE_TRAVEL_MS, research.shownFrom());
      if (!(await newerSave(after))) {
        throw new Error(`no newer Save came in 5 minutes, so ${nothingDone}`);
      }
      const again = await isAsKnown(withPanels);
      if (!again.levelAgrees) {
        throw new Error(
          "the Research level on screen is not the newer Save's either"
        );
      }
      if (!again.allAgree && again.total !== "short") {
        log(
          "info",
          "the newer Save shows where everything is: take the rate on screen"
        );
      }
      return { total: again.total, waited: true };
    },
  };
};
