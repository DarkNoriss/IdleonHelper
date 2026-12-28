// The `lenses` mode (#411): places the Lenses once. It takes the active
// character to the World 7 town, opens the Research screen, makes sure the
// Save is true, plays the plan's drags with a check after each, reads the
// rate they give, and leaves the character there.
//
// The plan is the one-use one (ADR 0056): today's EXP per hour never drops.
// Research Auto (#420) places a layout of its own by the same work.

import { errorMessage } from "../../../../shared/error-message";
import {
  agrees,
  checkedStep,
  type LensJob,
  type LensJobRequest,
  MOST_DIGITS,
  type RateBasis,
  totalRate,
} from "../../../../shared/research/lens-job";
import {
  isOnReach,
  type LensStep,
  middleOf,
  played,
} from "../../../../shared/research/lens-moves";
import {
  insightPerHour,
  lensesPerObservation,
  lensSum,
  type PlacedLens,
} from "../../../../shared/research/rules";
import { openWorlds } from "../../../../shared/research/trip";
import type { Lens } from "../../../../types/research";
import type { RunSave } from "../../../save/run-save";
import { endsHere } from "../../_shared/away/go-away";
import { FrozenFrames } from "../../_shared/back-off";
import {
  createPlayer,
  KIND_NAMES,
  placeOf,
  type StepFailure,
  stepText,
} from "./lens-player";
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
  /** The plan ended with a Lens on the clipboard, and its other moves were not
   *  made. */
  isUnfinished?: true;
};

/** No Save came to say where the Lenses are, so another wait is no use. */
class NoNewerSave extends Error {}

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

  let hasDragged = false;

  const player = createPlayer(deps, (lenses, sure) => {
    hasDragged = true;
    memory.dragged(lenses, now(), sure && untold.length === 0 && !hasFailed);
  });
  /** A move of the plan failed, so its Lens may be anywhere. */
  let hasFailed = false;

  /** The Lenses that lie outside the Lens panel, for the log; "" for none. */
  let beside = "";

  const askPlan = async (
    multiplier: number | null,
    onlyLoose = false
  ): Promise<LensJob> => {
    const { lenses } = research.lenses();
    const job = await plan({
      onlyLoose,
      account: research.account(),
      lenses,
      multiplier,
      layout:
        given === null
          ? memory.undone(character, now())
          : given.map(({ kind, observation }) => ({ kind, observation })),
      given: given !== null,
    });
    beside = job.outOfReach
      .map((slot) => {
        const { x, y } = middleOf(lenses, slot);
        return `the ${KIND_NAMES[lenses[slot]!.kind!]} at ${Math.round(x)}, ${Math.round(y)} lies outside the Lens panel and has to be moved by hand`;
      })
      .join(", ");
    return job;
  };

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
    const came = await check.newerSave(memory.shownFrom());
    if (came && sameLenses(research.saved().lenses, lenses)) {
      untold = [];
      player.sawMoves(lenses);
      return null;
    }
    await deps.keepFrame("lens-not-in-save");
    return {
      ok: false,
      reason: came
        ? "the Save does not show every Lens where it was put"
        : "no Save showed the moves in 5 minutes",
      lenses,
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

  /** The total rate before the first move; null when it is not known. */
  let rateBefore: number | null = null;

  /** The end line: whether the rate is lower than it was, and why. */
  const sayPlaced = (total: Total): void => {
    const lenses =
      beside === "" ? "every Lens" : "every Lens on the Lens panel";
    if (total === "short") {
      log("info", `${lenses} is in its place`);
      return;
    }
    const rate = `${lenses} is in its place: ${digits(total)} EXP per hour`;
    const isLower =
      rateBefore !== null && total < rateBefore && !agrees(total, rateBefore);
    if (isLower && given === null) {
      log(
        "warn",
        `${rate}, ${digits(rateBefore!)} before: a fault, the one-use plan never lowers it`
      );
      return;
    }
    const before = rateBefore === null ? "" : `, ${digits(rateBefore)} before`;
    const why =
      given === null
        ? " (the one-use plan: the most EXP per hour today)"
        : isLower
          ? ". Lower on purpose, and just what the plan says: Research Auto places the Lenses for the EXP of the next 30 days, and the Optical Monocles collect Insight first (an Investment)"
          : " (Research Auto's plan: the most EXP over the next 30 days)";
    log("info", `${rate}${before}${why}`);
  };

  /** Plays the way to the layout. */
  const playPlan = async (
    multiplier: number | null,
    onlyLoose = false
  ): Promise<Played> => {
    untold = [];
    hasFailed = false;
    const job = await askPlan(multiplier, onlyLoose);
    // The planner reads a Research screen that was just opened, too.
    const { counted: _, ...account } = research.account();
    const basis: RateBasis = { account, multiplier };
    player.begin(basis);
    if (beside !== "") {
      log("warn", `${beside}: the others are placed`);
    }
    if (job.steps.length === 0) {
      if (!onlyLoose) {
        memory.finished(character);
        log(
          "info",
          `every Lens${beside === "" ? "" : " on the Lens panel"} is where the plan wants it`
        );
      }
      return { ok: true };
    }
    if (!onlyLoose) {
      memory.startsOn(character, job.layout, now());
    }
    let { lenses } = research.lenses();
    movesLeft = job.steps.length;
    /** Slots of the Lenses that lay over another one and wait to go back. */
    const aside = new Set<number>();
    /** Ends the plan, with those Lenses back on their Observations: after the
     *  last plan of a Run nothing else puts them there. */
    const giveUp = async (
      failed: StepFailure,
      from: number
    ): Promise<StepFailure> => {
      hasFailed = true;
      let { expected, lenses: is } = failed;
      for (const step of job.steps.slice(from)) {
        if (step.aside !== "back" || !aside.has(step.slot)) {
          continue;
        }
        log(
          "info",
          `${stepText(step)}: it was put aside for the move that failed`
        );
        // Its lines were worked out for a move that worked.
        const result = await player.play(
          is,
          checkedStep(basis, player.ways(is), step)
        );
        is = result.lenses;
        expected = played(expected, step);
        if (result.ok) {
          moved++;
        } else {
          log(
            "warn",
            `the ${KIND_NAMES[step.kind]} was put aside and is not back on ${placeOf(step.to)}: ${result.reason}`
          );
        }
      }
      return { ...failed, lenses: is, expected };
    };
    for (const [i, step] of job.steps.entries()) {
      log("info", `move ${i + 1} of ${job.steps.length}: ${stepText(step)}`);
      if (buildsOnUntold(lenses, step)) {
        const failed = await seeUntold(lenses);
        if (failed !== null) {
          return giveUp(failed, i);
        }
      }
      const result = await player.play(lenses, step);
      if (!result.ok) {
        return giveUp(result, i + 1);
      }
      if (step.aside === "out") {
        aside.add(step.slot);
      } else {
        aside.delete(step.slot);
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
      await deps.keepFrame("lens-total-rate");
      memory.dragged(lenses, now(), false);
      const isLess = total !== "short" && total < rateAfter;
      return {
        ok: false,
        reason: `the total rate reads ${total === "short" ? "1e9 or more" : digits(total)} after the moves, ${isLess ? "less than" : "not"} the ${digits(rateAfter)} the plan gives for this layout: a fault`,
        lenses,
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
    if (!onlyLoose) {
      memory.finished(character);
      sayPlaced(total);
    }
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
    if (!(await check.newerSave(memory.shownFrom()))) {
      throw new NoNewerSave(
        `${failed.reason}, and no newer Save came in 5 minutes to say where the Lenses are: the next Run goes on${waiting(failed.lenses)}`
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

  /**
   * After a job that failed: puts every Lens that lies on no Observation on
   * one, by a newer Save (#757). Says how it ended; only a stop and Frozen
   * Frames throw.
   */
  const placeLoose = async (): Promise<string> => {
    const left = movesLeft;
    log("info", "look in a newer Save for a Lens on no Observation");
    try {
      if (!(await check.newerSave(memory.shownFrom()))) {
        return "no newer Save says whether a Lens is left on no Observation";
      }
      const total = await check.readTotal(null);
      const played = await playPlan(await multiplierFrom(total), true);
      return played.ok
        ? `no Lens that has a free place is left on no Observation${beside === "" ? "" : `, but ${beside}`}`
        : `a Lens may be left on no Observation: ${played.reason}`;
    } catch (error) {
      if (endsHere(error)) {
        throw error;
      }
      return `a Lens may be left on no Observation: ${errorMessage(error)}`;
    } finally {
      movesLeft = left;
    }
  };

  /** The Lenses on the clipboard that a move can take, for the log; "" for
   *  none. */
  const waiting = (lenses: readonly Lens[]): string => {
    const names = lenses.flatMap(({ kind, observation }, slot) =>
      kind !== null && observation === null && isOnReach(lenses, slot)
        ? [`the ${KIND_NAMES[kind]}`]
        : []
    );
    return names.length === 0
      ? ""
      : `, with ${names.join(" and ")} on the clipboard`;
  };

  const placeByPlan = async (total: Total): Promise<Placed> => {
    rateBefore = total === "short" ? null : total;
    const multiplier = await multiplierFrom(total);
    const played = await playPlan(multiplier);
    if (played.ok) {
      return { moved, off: null };
    }
    const { multiplier: then, off } = await recover(played, multiplier);
    if (off !== null) {
      const left = waiting(research.lenses().lenses);
      if (left !== "") {
        log(
          "warn",
          `the rate is off the formula and the plan is not finished${left}; ${await placeLoose()}`
        );
        return { moved, off, isUnfinished: true };
      }
      memory.finished(character);
      return { moved, off };
    }
    const again = await playPlan(then);
    if (again.ok) {
      return { moved, off: null };
    }
    if (again.off) {
      memory.finished(character);
      log("warn", `${again.reason}; ${await placeLoose()}`);
      return { moved, off: again.off };
    }
    throw new ScreenDisagrees(`${again.reason}, after a second plan`);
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
    /** Lenses the last plan left outside the Lens panel, for the log. */
    beside: (): string => beside,
    moved: (): number => moved,
    /** Places the layout, with the total rate on screen before it. */
    place: async (total: Total): Promise<Placed> => {
      try {
        return await placeByPlan(total);
      } catch (error) {
        const isLoose = research
          .lenses()
          .lenses.some(({ observation }) => observation === null);
        if (
          endsHere(error) ||
          error instanceof NoNewerSave ||
          !(hasDragged || isLoose)
        ) {
          throw error;
        }
        const text = `${errorMessage(error)}; ${await placeLoose()}`;
        throw error instanceof ScreenDisagrees
          ? new ScreenDisagrees(text)
          : new Error(text);
      }
    },
  };
};

/** The character whose Lenses are now where its plan wants them; null when they
 *  are not. */
export const runLenses = async (deps: LensesDeps): Promise<number | null> => {
  const { log, now, memories } = deps;
  const memory = memories.lenses;
  const research = researchNow(deps);
  if (typeof research === "string") {
    log("warn", `no Lens moved: ${research}`);
    return null;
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
    const beside = work.beside();
    return `every Lens is where the plan wants it, by the last Save${beside === "" ? "" : `, but ${beside}`}`;
  };
  const reason = await nothingToDo();
  if (reason !== null) {
    log("info", `no Lens moved: ${reason}`);
    return isPlaced ? character : null;
  }

  await visitResearch(
    deps,
    { whereabouts: research.saved().whereabouts, left: work.left },
    async (openAnew) => {
      reopen = openAnew;
      const { total } = await check.makeSure({ withPanels: true });
      isPlaced = (await work.place(total)).off === null;
    }
  );
  return isPlaced ? character : null;
};
