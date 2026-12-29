// The `lenses` mode (#411): places the Lenses once. It takes the active
// character to the World 7 town, opens the Research screen, makes sure the
// Save is true, plays the plan's drags with a check after each, reads the
// rate they give, and leaves the character there.
//
// The layout is the best one over 7 days, placed once and left alone (ADR 0113).
// A Run goes by its own Save and screen alone: of an earlier one it knows only
// when the last drag was sent.

import { errorMessage } from "../../../../shared/error-message";
import {
  agrees,
  checkedStep,
  type LensJob,
  type LensJobRequest,
  MOST_DIGITS,
  provingLines,
  type RateBasis,
  totalRate,
} from "../../../../shared/research/lens-job";
import {
  isOnReach,
  isOutOfReach,
  type LensStep,
  middleOf,
  observationPoint,
  played,
} from "../../../../shared/research/lens-moves";
import {
  insightPerHour,
  lensesPerObservation,
  lensSum,
  type PlacedLens,
} from "../../../../shared/research/rules";
import { openWorlds } from "../../../../shared/world-map/reach";
import type { Lens } from "../../../../types/research";
import type { RunSave } from "../../../save/run-save";
import { endsHere } from "../../_shared/away/go-away";
import { FrozenFrames } from "../../_shared/back-off";
import { isCovered } from "../../game-nav/world-map";
import {
  createPlayer,
  digits as numberText,
  KIND_NAMES,
  lineText,
  placeOf,
  pointText,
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
  /** The rate is more than 1% off the formula, so nothing more was moved. */
  off: FormulaOff | null;
  /** Why not every Lens is known to be where the plan wants it; null when each
   *  was seen there. */
  unfinished: string | null;
};

/** No Save came to say where the Lenses are, so another wait is no use. */
class NoNewerSave extends Error {}

/** How often a line of the end proof is read before it counts as not agreed. */
const LINE_READS = 2;
/** The mouse moves that every hover starts with. */
const FIRST_MOVES = 2;

const NO_LENS_MOVED = "no Lens was moved";

const sameLenses = (
  a: readonly PlacedLens[],
  b: readonly PlacedLens[]
): boolean => {
  const places = (list: readonly PlacedLens[]) =>
    list
      .map(({ kind, observation }) => `${kind} ${observation}`)
      .sort()
      .join();
  return places(a) === places(b);
};

/** For each slot, the one that has its Lens in `saved`, where the same Lenses
 *  lie: a press can have taken an alike one, and then the two changed places
 *  (#784). */
const slotsIn = (
  lenses: readonly PlacedLens[],
  saved: readonly PlacedLens[]
): number[] => {
  const isSame = (a: PlacedLens, b: PlacedLens): boolean =>
    a.kind === b.kind && a.observation === b.observation;
  const changed = [...saved.keys()].filter(
    (slot) => !isSame(lenses[slot]!, saved[slot]!)
  );
  const free = new Set(changed);
  const slots = [...saved.keys()];
  for (const slot of changed) {
    const other = [...free].find((one) => isSame(lenses[slot]!, saved[one]!))!;
    free.delete(other);
    slots[slot] = other;
  }
  return slots;
};

const digits = (value: number): string =>
  Math.round(value).toLocaleString("en-US");

/** How many Lenses lie on an Observation. */
const onObservations = (lenses: readonly Lens[]): number =>
  lenses.filter(
    ({ kind, observation }) => kind !== null && observation !== null
  ).length;

/** What the Lenses need on the open Research screen. */
export const createLensWork = (
  deps: LensWorkDeps,
  research: ResearchNow,
  check: ResearchCheck,
  /** A layout to place as it is; null for the best one over 7 days. */
  given: readonly PlacedLens[] | null = null
) => {
  const { log, now, plan, memories } = deps;
  const memory = memories.lenses;

  /** Moves no line on screen could tell, until a Save shows them. */
  let untold: LensStep[] = [];
  /** Moves of the plan not made yet, for the log. */
  let movesLeft = 0;
  /** Where the last plan of all the Lenses wants them. */
  let goal: readonly PlacedLens[] = [];
  /** Whether a Save, or the lines after the last move, show them there. */
  const isAtGoal = (): boolean => {
    const { lenses, sure } = research.lenses();
    return sure && sameLenses(lenses, goal);
  };

  let hasDragged = false;
  /** Why the job failed first. */
  let failedBy: string | null = null;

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
          ? null
          : given.map(({ kind, observation }) => ({ kind, observation })),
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

  /** Waits for a Save that shows the moves no line could tell, and gives the
   *  Lenses as it has them: an alike one can be the one that moved. */
  const seeUntold = async (
    lenses: Lens[]
  ): Promise<{ ok: true; lenses: Lens[] } | StepFailure> => {
    log(
      "info",
      "the screen cannot tell where every Lens is: wait for a Save that shows them"
    );
    const came = await check.newerSave(memory.shownFrom());
    const saved = research.saved().lenses;
    if (came && sameLenses(saved, lenses)) {
      untold = [];
      player.sawMoves();
      return { ok: true, lenses: saved };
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
   *  its Lens is not there, its target is still full, or a loose Lens that went
   *  aside still lies over it (#801). */
  const buildsOnUntold = (lenses: Lens[], { slot, to }: LensStep): boolean => {
    const stillOn = untold.filter(({ from }) => to !== null && from === to);
    const on = lenses.filter(({ observation }) => observation === to).length;
    return (
      untold.some(
        (move) => move.slot === slot || (move.from === null && move.to === null)
      ) ||
      (stillOn.length > 0 &&
        on + stillOn.length >= lensesPerObservation(research.account().level))
    );
  };

  const sayProven = (byLine: number, bySave: number): void =>
    log(
      "info",
      `proven in place: ${byLine} Lenses by a line on screen, ${bySave} by a Save`
    );

  /** Whether every Lens is where it should be, after the last move: each by a
   *  line that would read something else without it, or all by a newer Save. A
   *  press can have taken another Lens than the one meant, and that one's own
   *  move was checked before (#796). */
  const prove = async (
    basis: RateBasis,
    lenses: Lens[]
  ): Promise<StepFailure | null> => {
    const { lines, unproven } = provingLines(basis, lenses);
    if (untold.length > 0 || unproven.length > 0) {
      const seen = await seeUntold(lenses);
      if (!seen.ok) {
        return seen;
      }
      sayProven(0, onObservations(lenses));
      return null;
    }
    for (const line of lines) {
      let value: number | null = null;
      let isRead = false;
      // The game can miss a mouse move, and a Save takes minutes.
      for (let reads = 0; !isRead && reads < LINE_READS; reads++) {
        const read = await player.readLine(line, lenses);
        ({ value } = read);
        isRead = value !== null && agrees(value, line.value);
        if (!isRead) {
          await deps.keepFrame("lens-end-check");
          const mouse =
            line.observation === null
              ? ""
              : `, after ${read.moves} mouse moves to ${pointText(observationPoint(line.observation))}`;
          log(
            "info",
            `the end check: ${lineText(line)} reads ${numberText(value)}, expected ${numberText(line.value)}${mouse}; the line there says "${read.text}"`
          );
        } else if (read.moves > FIRST_MOVES) {
          log(
            "info",
            `the end check: ${lineText(line)} showed after ${read.moves} mouse moves`
          );
        }
      }
      if (!isRead) {
        memory.dragged(lenses, now(), false);
        return {
          ok: false,
          reason: `not every Lens is in its place: ${lineText(line)} reads ${numberText(value)}, and would read ${numberText(line.value)} with them there`,
          lenses,
          expected: lenses,
          sameFrames: false,
        };
      }
    }
    sayProven(onObservations(lenses), 0);
    return null;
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
    const before = rateBefore === null ? "" : `, ${digits(rateBefore)} before`;
    const isLower =
      rateBefore !== null && total < rateBefore && !agrees(total, rateBefore);
    const why = isLower
      ? ". Lower on purpose: this is what the best layout over the next 7 days gives at first, while its Optical Monocles collect Insight"
      : " (the best layout over the next 7 days)";
    log(
      "info",
      `${rate}${before}${given === null ? why : " (the layout given)"}`
    );
  };

  /** Plays the way to the layout. */
  const playPlan = async (
    multiplier: number | null,
    onlyLoose = false
  ): Promise<Played> => {
    untold = [];
    hasFailed = false;
    const job = await askPlan(multiplier, onlyLoose);
    if (!onlyLoose) {
      goal = job.layout;
    }
    // The planner reads a Research screen that was just opened, too.
    const { counted: _, ...account } = research.account();
    const basis: RateBasis = { account, multiplier };
    player.begin(basis);
    if (beside !== "") {
      log("warn", `${beside}: the others are placed`);
    }
    if (job.steps.length === 0) {
      if (!onlyLoose) {
        log(
          "info",
          `every Lens${beside === "" ? "" : " on the Lens panel"} is where the plan wants it`
        );
      }
      return { ok: true };
    }
    let { lenses } = research.lenses();
    /** The moves by the slots that the last Save had the Lenses in. */
    let { steps } = job;
    movesLeft = steps.length;
    /** Slots of the Lenses that lay over another one and wait to go back. */
    let aside = new Set<number>();
    /** Ends the plan, with those Lenses back on their Observations: after the
     *  last plan of a Run nothing else puts them there. */
    const giveUp = async (
      failed: StepFailure,
      from: number
    ): Promise<StepFailure> => {
      hasFailed = true;
      let { expected, lenses: is } = failed;
      for (const step of steps.slice(from)) {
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
        if (!result.ok) {
          log(
            "warn",
            `the ${KIND_NAMES[step.kind]} was put aside and is not back on ${placeOf(step.to)}: ${result.reason}`
          );
        }
      }
      return { ...failed, lenses: is, expected };
    };
    for (let i = 0; i < steps.length; i++) {
      log("info", `move ${i + 1} of ${steps.length}: ${stepText(steps[i]!)}`);
      if (buildsOnUntold(lenses, steps[i]!)) {
        const seen = await seeUntold(lenses);
        if (!seen.ok) {
          return giveUp(seen, i);
        }
        const slots = slotsIn(lenses, seen.lenses);
        ({ lenses } = seen);
        steps = steps.map((one) => ({ ...one, slot: slots[one.slot]! }));
        aside = new Set([...aside].map((slot) => slots[slot]!));
      }
      const step = steps[i]!;
      const result = await player.play(lenses, step);
      if (!result.ok) {
        return giveUp(result, i + 1);
      }
      // One that lay loose has no "back" of its own for this move.
      if (step.aside === "out" && step.from !== null) {
        aside.add(step.slot);
      } else {
        aside.delete(step.slot);
      }
      ({ lenses } = result);
      movesLeft--;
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
    const failed = await prove(basis, lenses);
    if (failed !== null) {
      return failed;
    }
    if (total !== "short") {
      check.takeRate(total);
    }
    if (!onlyLoose) {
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
    failedBy ??= failed.reason;
    log(
      "warn",
      `${failed.reason}: wait for a Save written after the last move, at most 5 minutes`
    );
    if (!(await check.newerSave(memory.shownFrom()))) {
      throw new NoNewerSave(
        `${failed.reason}, and no newer Save came in 5 minutes to say where the Lenses are: the next Run plans anew${waiting(failed.lenses)}`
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
      if (isAtGoal()) {
        sayProven(0, onObservations(research.saved().lenses));
      }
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
   * one, by a newer Save (#757). Says how it ended; only a stop, Frozen Frames
   * and what lies over the game and does not close throw.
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
      if (endsHere(error) || isCovered(error)) {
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
      return { off: null, unfinished: null };
    }
    const { multiplier: then, off } = await recover(played, multiplier);
    if (off !== null) {
      if (isAtGoal()) {
        return { off, unfinished: null };
      }
      const left = waiting(research.lenses().lenses);
      const text = `the rate is off the formula and the plan is not finished${left}`;
      if (left !== "") {
        const unfinished = `${text}; ${await placeLoose()}`;
        log("warn", unfinished);
        return { off, unfinished };
      }
      return { off, unfinished: text };
    }
    const again = await playPlan(then);
    if (again.ok) {
      return { off: null, unfinished: null };
    }
    if (again.off) {
      const unfinished = `${again.reason}; ${await placeLoose()}`;
      log("warn", unfinished);
      return { off: again.off, unfinished: isAtGoal() ? null : unfinished };
    }
    throw new ScreenDisagrees(`${again.reason}, after a second plan`);
  };

  const mayBeLoose = (): boolean =>
    hasDragged ||
    research
      .lenses()
      .lenses.some((lens) => lens.observation === null && !isOutOfReach(lens));

  /** By the plan; after a failure at least every loose Lens. */
  const placeAll = async (total: Total): Promise<Placed> => {
    try {
      return await placeByPlan(total);
    } catch (error) {
      if (
        endsHere(error) ||
        isCovered(error) ||
        error instanceof NoNewerSave ||
        !mayBeLoose()
      ) {
        throw error;
      }
      failedBy ??= errorMessage(error);
      const text = `${errorMessage(error)}; ${await placeLoose()}`;
      throw error instanceof ScreenDisagrees
        ? new ScreenDisagrees(text)
        : new Error(text);
    }
  };

  return {
    /** What a stop leaves undone. */
    left: (): string =>
      movesLeft > 0
        ? `${movesLeft} moves of the plan are left: the next Run plans anew`
        : "",
    /** Whether the plan has a move, by what is known now. */
    hasMoves: async (multiplier: number | null): Promise<boolean> =>
      (await askPlan(multiplier)).steps.length > 0,
    /** Lenses the last plan left outside the Lens panel, for the log. */
    beside: (): string => beside,
    /** Places the layout, with the total rate on screen before it. */
    place: async (total: Total): Promise<Placed> => {
      try {
        return await placeAll(total);
      } catch (error) {
        if (isCovered(error) && mayBeLoose()) {
          const first = failedBy === null ? "" : `${failedBy}; `;
          log(
            "warn",
            `${first}${errorMessage(error)}: a Lens may be left on no Observation${waiting(research.lenses().lenses)}`
          );
        }
        throw error;
      }
    },
  };
};

export const runLenses = async (deps: LensesDeps): Promise<void> => {
  const { log } = deps;
  const research = researchNow(deps);
  if (typeof research === "string") {
    log("warn", `no Lens moved: ${research}`);
    return;
  }
  let reopen = async (): Promise<void> => {};
  const check = createResearchCheck(deps, research, {
    reopen: () => reopen(),
    nothingDone: NO_LENS_MOVED,
  });
  const work = createLensWork(deps, research, check);

  /** Why there is no way to any work; null when there may be some. */
  const nothingToDo = (): string | null => {
    if (!research.account().observations.some(({ found }) => found)) {
      return "no Observation is found yet, so there is no place for a Lens";
    }
    return openWorlds(research.saved().whereabouts) < RESEARCH_WORLD
      ? "World 7 is not open to the active character"
      : null;
  };
  const reason = nothingToDo();
  if (reason !== null) {
    log("info", `no Lens moved: ${reason}`);
    return;
  }

  await visitResearch(
    deps,
    { whereabouts: research.saved().whereabouts, left: work.left },
    async (openAnew) => {
      reopen = openAnew;
      const known = await check.makeSure({
        withLenses: true,
        isDone: async (multiplier) => !(await work.hasMoves(multiplier)),
      });
      if (known === null) {
        const beside = work.beside();
        log(
          "info",
          `no Lens moved: every Lens is where the plan wants it, by the last Save${beside === "" ? "" : `, but ${beside}`}`
        );
        return;
      }
      const { unfinished } = await work.place(known.total);
      if (unfinished !== null) {
        throw new ScreenDisagrees(unfinished);
      }
    }
  );
};
