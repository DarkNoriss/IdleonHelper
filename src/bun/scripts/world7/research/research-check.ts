// The open Research screen against what is known of the account (#411, #415,
// #420): nothing moves and nothing is bought before the two agree, or a newer
// Save says where everything is.

import { panelSum } from "../../../../shared/research/lens-job";
import { lensSum, owned } from "../../../../shared/research/rules";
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

  /** The total rate, and whether the level and the points are those known; one
   *  warning line for each difference. */
  const look = async (): Promise<{
    total: Total;
    levelAgrees: boolean;
    pointsAgree: boolean;
  }> => {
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
    const total = await readTotal(null);
    log(
      "info",
      total === "short"
        ? "the total rate is 1e9 or more: too short on screen to check by"
        : `the total rate reads ${digits(total)}`
    );
    return { total, levelAgrees, pointsAgree };
  };

  /** The multiplier that a rate shows with everything where it is now; null
   *  when it is too short. */
  const multiplierBy = (total: Total): number | null => {
    const sum = lensSum(research.account()).value;
    return total !== "short" && sum > 0 && total > 0 ? total / sum : null;
  };

  /** The same for a rate that is right: the page and the alerts have it from
   *  then on. */
  const takeRate = (total: Total): number | null => {
    if (total !== "short") {
      memories.lenses.readRate(character, research.account(), total, now());
    }
    return multiplierBy(total);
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
    /**
     * Makes sure where everything is, by a Save from after the Run began: no
     * earlier Run's rate says whether something moved since the last one. The
     * total rate then; null when there is nothing to do, which `isDone` may say
     * by the last Save. Throws when no newer one came.
     */
    makeSure: async ({
      withLenses,
      isDone,
    }: {
      /** Also that a Save shows every Lens the account has earned. */
      withLenses: boolean;
      isDone: (multiplier: number | null) => Promise<boolean>;
    }): Promise<{ total: Total } | null> => {
      const seen = await look();
      const isWaiting = withLenses && research.lensesWaiting() > 0;
      const isSure = research.isSure();
      if (!isSure) {
        log("info", "the last Save is older than what an earlier Run did");
      }
      if (isWaiting) {
        log("info", "the account has earned a Lens the Save does not show");
      }
      if (
        isSure &&
        !isWaiting &&
        research.builtAt() > 0 &&
        seen.levelAgrees &&
        seen.pointsAgree &&
        // Not taken: a Lens moved by hand since the Save makes it a wrong one.
        (await isDone(multiplierBy(seen.total)))
      ) {
        return null;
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
      const { total, levelAgrees } = await look();
      if (!levelAgrees) {
        throw new Error(
          "the Research level on screen is not the newer Save's either"
        );
      }
      return { total };
    },
  };
};
