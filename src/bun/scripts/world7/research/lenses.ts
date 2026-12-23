// The `lenses` mode (#411): places the Lenses once. It takes the active
// character to the World 7 town, opens the Research screen, makes sure the
// Save is true, plays the plan's drags with a check after each, reads the
// rate they give, and brings the character back.
//
// The plan is the one-use one (ADR 0056): today's EXP per hour never drops.
// Research Auto (#420) places a layout of its own by the same work.

import {
  agrees,
  type LensJob,
  type LensJobRequest,
  MOST_DIGITS,
  totalRate,
} from "../../../../shared/research/lens-job";
import type { LensStep } from "../../../../shared/research/lens-moves";
import {
  insightPerHour,
  lensesPerObservation,
  lensSum,
  type PlacedLens,
} from "../../../../shared/research/rules";
import { openWorlds } from "../../../../shared/research/trip";
import type { Lens } from "../../../../types/research";
import type { RunSave } from "../../../save/run-save";
import { FrozenFrames } from "../../_shared/back-off";
import { createPlayer, type StepFailure, stepText } from "./lens-player";
import {
  createResearchCheck,
  type FormulaOff,
  formulaOff,
  type ResearchCheck,
  ScreenDisagrees,
  type Total,
} from "./research-check";
import { type Memories, type ResearchNow, researchNow } from "./research-now";
import { RESEARCH_WORLD, type VisitDeps, visitResearch } from "./visit";

export type LensWorkDeps = VisitDeps & {
  memories: Memories;
  /** Plans off the Bun main thread (ADR 0014). */
  plan: (request: LensJobRequest) => Promise<LensJob>;
};

export type LensesDeps = LensWorkDeps & { save: RunSave };

/** How placing a layout ended when it did not fail. */
export type Placed = {
  /** Lenses or Grid shapes moved. */
  moved: number;
  /** The rate is more than 1% off the formula, so nothing more was moved. */
  off: FormulaOff | null;
};

const NO_LENS_MOVED = "no Lens was moved";

const sameLenses = (a: readonly Lens[], b: readonly Lens[]): boolean => {
  const places = (list: readonly Lens[]) =>
    list
      .map(({ kind, observation }) => `${kind} ${observation}`)
      .sort()
      .join();
  return places(a) === places(b);
};

const digits = (value: number): string =>
  Math.round(value).toLocaleString("en-US");

/** What the Lenses need on the open Research screen. */
export const createLensWork = (
  deps: LensWorkDeps,
  research: ResearchNow,
  check: ResearchCheck,
  /** A layout to place as it is; null for the one-use plan. */
  given: readonly PlacedLens[] | null = null
) => {
  const { log, now, plan, memories } = deps;
  const { character } = research;
  const memory = memories.lenses;

  /** Moves no line on screen could tell, until a Save shows them. */
  let untold: LensStep[] = [];
  /** Moves of the plan not made yet, for the log. */
  let movesLeft = 0;

  /** Lenses dragged to where they should be. */
  let moved = 0;

  const player = createPlayer(deps, (lenses, sure) =>
    memory.dragged(character, lenses, now(), sure && untold.length === 0)
  );

  const askPlan = (multiplier: number | null): Promise<LensJob> =>
    plan({
      account: research.account(),
      lenses: research.lenses().lenses,
      multiplier,
      layout:
        given === null
          ? memory.undone(character, now())
          : given.map(({ kind, observation }) => ({ kind, observation })),
      given: given !== null,
    });

  type Played =
    | { ok: true }
    /** With every move seen to work, `off` is what the rate says. */
    | (StepFailure & { off?: FormulaOff | null });

  /** Waits for a Save that shows the moves no line could tell; null when it
   *  shows them. */
  const seeUntold = async (lenses: Lens[]): Promise<StepFailure | null> => {
    log(
      "info",
      "the screen cannot tell every move: wait for a Save that shows them"
    );
    const came = await check.newerSave(memory.shownFrom(character));
    if (came && sameLenses(research.saved().lenses, lenses)) {
      untold = [];
      return null;
    }
    return {
      ok: false,
      reason: came
        ? "the Save does not show every Lens where it was put"
        : "no Save showed the moves in 5 minutes",
      expected: lenses,
      sameFrames: false,
    };
  };

  /** Whether a step goes wrong when a move no line could tell did nothing:
   *  its Lens is not there, or its target is still full. */
  const buildsOnUntold = (lenses: Lens[], { slot, to }: LensStep): boolean => {
    const stillOn = untold.filter(({ from }) => to !== null && from === to);
    const on = lenses.filter(({ observation }) => observation === to).length;
    return (
      untold.some((move) => move.slot === slot) ||
      (stillOn.length > 0 &&
        on + stillOn.length >= lensesPerObservation(research.account().level))
    );
  };

  /** Plays the way to the layout. */
  const playPlan = async (multiplier: number | null): Promise<Played> => {
    untold = [];
    const job = await askPlan(multiplier);
    if (job.steps.length === 0) {
      memory.finished(character);
      log("info", "every Lens is where the plan wants it");
      return { ok: true };
    }
    memory.startsOn(character, job.layout, now());
    let { lenses } = research.lenses();
    movesLeft = job.steps.length;
    for (const [i, step] of job.steps.entries()) {
      log("info", `move ${i + 1} of ${job.steps.length}: ${stepText(step)}`);
      if (buildsOnUntold(lenses, step)) {
        const failed = await seeUntold(lenses);
        if (failed !== null) {
          return failed;
        }
      }
      const result = await player.play(lenses, step);
      if (!result.ok) {
        return result;
      }
      ({ lenses } = result);
      movesLeft--;
      moved++;
      if (!result.told) {
        untold.push(step);
      }
    }
    const { rateAfter } = job;
    const isChecked = rateAfter !== null && rateAfter < MOST_DIGITS;
    const total = await check.readTotal(isChecked ? rateAfter : null);
    if (isChecked && (total === "short" || !agrees(total, rateAfter))) {
      return {
        ok: false,
        reason: `the total rate after the moves: predicted ${digits(rateAfter)}, read ${total === "short" ? "1e9 or more" : digits(total)}`,
        expected: lenses,
        sameFrames: false,
        off: untold.length === 0 ? formulaOff(rateAfter, total) : null,
      };
    }
    if (untold.length > 0) {
      const failed = await seeUntold(lenses);
      if (failed !== null) {
        return failed;
      }
    }
    if (total !== "short") {
      check.takeRate(total);
    }
    memory.finished(character);
    log(
      "info",
      total === "short"
        ? "every Lens is in its place"
        : `every Lens is in its place: ${digits(total)} EXP per hour${job.rateNow === null ? "" : `, ${digits(job.rateNow)} before`}`
    );
    return { ok: true };
  };

  const multiplierFrom = async (total: Total): Promise<number | null> =>
    check.takeRate(total) ??
    (total === "short" ? await check.multiplierOfPanel() : null);

  /** Finds out from a newer Save what the game has, once a Run. */
  const recover = async (
    failed: StepFailure,
    before: number | null
  ): Promise<{ multiplier: number | null; off: FormulaOff | null }> => {
    log(
      "warn",
      `${failed.reason}: wait for a Save written after the last move, at most 5 minutes`
    );
    if (!(await check.newerSave(memory.shownFrom(character)))) {
      throw new Error(
        `${failed.reason}, and no newer Save came in 5 minutes: the Lenses stay as they are`
      );
    }
    const isPlanned = sameLenses(research.saved().lenses, failed.expected);
    const account = research.account();
    if (isPlanned) {
      if (failed.sameFrames) {
        throw new FrozenFrames(
          "the Frame stays byte-identical after a Lens move a newer Save shows"
        );
      }
      const zeros = new Set([
        ...lensSum(account).missing,
        ...insightPerHour(account).missing,
      ]);
      log(
        "warn",
        `the Save shows the Lenses as planned, so the line did not read or the formula is off: the layout stays, and the rate on screen is taken${zeros.size > 0 ? `. Counted as 0: ${[...zeros].join(", ")}` : ""}`
      );
    } else {
      log("info", "plan again from the Lenses in the newer Save");
    }
    const total = await check.readTotal(null);
    return {
      multiplier: await multiplierFrom(total),
      off:
        isPlanned && before !== null
          ? formulaOff(totalRate(account, before), total)
          : null,
    };
  };

  return {
    /** What a stop leaves undone. */
    left: (): string =>
      movesLeft > 0
        ? `${movesLeft} moves of the plan are left: the next Run goes on from there`
        : "",
    /** Whether the plan has a move, by what is known now. */
    hasMoves: async (): Promise<boolean> =>
      (await askPlan(null)).steps.length > 0,
    moved: (): number => moved,
    /** Places the layout, with the total rate on screen before it. */
    place: async (total: Total): Promise<Placed> => {
      const multiplier = await multiplierFrom(total);
      const played = await playPlan(multiplier);
      if (played.ok) {
        return { moved, off: null };
      }
      const { multiplier: then, off } = await recover(played, multiplier);
      if (off !== null) {
        memory.finished(character);
        return { moved, off };
      }
      const again = await playPlan(then);
      if (!again.ok && again.off) {
        memory.finished(character);
        return { moved, off: again.off };
      }
      if (!again.ok) {
        throw new ScreenDisagrees(
          `${again.reason}, after a second plan: the Lenses stay as they are`
        );
      }
      return { moved, off: null };
    },
  };
};

/** Whether the Lenses are where its plan wants them. */
export const runLenses = async (deps: LensesDeps): Promise<boolean> => {
  const { log, now, memories } = deps;
  const memory = memories.lenses;
  const research = researchNow(deps);
  if (typeof research === "string") {
    log("warn", `no Lens moved: ${research}`);
    return false;
  }
  const { character } = research;
  let reopen = async (): Promise<void> => {};
  const check = createResearchCheck(deps, research, {
    reopen: () => reopen(),
    nothingDone: NO_LENS_MOVED,
  });
  const work = createLensWork(deps, research, check);

  let isPlaced = false;
  /** Whether there is a reason to stay; null when there may be work. */
  const nothingToDo = async (): Promise<string | null> => {
    if (!research.account().observations.some(({ found }) => found)) {
      return "no Observation is found yet, so there is no place for a Lens";
    }
    if (openWorlds(research.saved().whereabouts) < RESEARCH_WORLD) {
      return "World 7 is not open to the active character";
    }
    if (
      !research.isSure() ||
      research.lensesWaiting() > 0 ||
      (await work.hasMoves())
    ) {
      return null;
    }
    // What an earlier Run left undone lies by now: plan anew.
    if (memory.undone(character, now()) !== null) {
      memory.finished(character);
      if (await work.hasMoves()) {
        return null;
      }
    }
    isPlaced = true;
    return "every Lens is where the plan wants it, by the last Save";
  };
  const reason = await nothingToDo();
  if (reason !== null) {
    log("info", `no Lens moved: ${reason}`);
    return isPlaced;
  }

  const stays = await visitResearch(
    deps,
    {
      character,
      whereabouts: () => research.saved().whereabouts,
      newerSave: (timeoutMs) => research.newer(0, timeoutMs),
      left: work.left,
    },
    async (openAnew) => {
      reopen = openAnew;
      const { total } = await check.makeSure({ withPanels: true });
      isPlaced = (await work.place(total)).off === null;
    }
  );
  if (stays !== null) {
    log("warn", `no Lens moved: ${stays}`);
  }
  return isPlaced;
};
