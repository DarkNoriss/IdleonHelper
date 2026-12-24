// The `shapes` mode (#415): moves the Grid shapes once. It takes the active
// character to the World 7 town, opens the Research screen, makes sure the
// Save is true, measures the Additive part when it is not known, plays the
// plan's moves with a check after each, and brings the character back.
// Research Auto (#420) places a layout of its own by the same work.

import {
  outsideFromRates,
  outsideOf,
} from "../../../../shared/research/additive-part";
import {
  expPerHour,
  lensSum,
  type OutsideMultiplier,
  type ResearchAccount,
} from "../../../../shared/research/rules";
import {
  layoutFault,
  type ShapeJob,
  type ShapeJobRequest,
} from "../../../../shared/research/shape-job";
import { samePlace } from "../../../../shared/research/shape-moves";
import type { Point } from "../../../../shared/research/tables";
import { openWorlds } from "../../../../shared/research/trip";
import type { GridShape } from "../../../../types/research";
import type { RunSave } from "../../../save/run-save";
import { FrozenFrames } from "../../_shared/back-off";
import type { Placed } from "./lenses";
import {
  createResearchCheck,
  type FormulaOff,
  formulaOff,
  type ResearchCheck,
  ScreenDisagrees,
} from "./research-check";
import { type Memories, type ResearchNow, researchNow } from "./research-now";
import {
  createShapePlayer,
  digits,
  type MoveFailure,
  moveText,
  SETTLE_MS,
  shapeName,
  type Total,
} from "./shape-player";
import { RESEARCH_WORLD, type VisitDeps, visitResearch } from "./visit";

export type ShapeWorkDeps = VisitDeps & {
  memories: Memories;
  /** Plans off the Bun main thread (ADR 0014). */
  plan: (request: ShapeJobRequest) => Promise<ShapeJob>;
};

export type ShapesDeps = ShapeWorkDeps & {
  save: RunSave;
  /** A layout to play as it is, from the dev command server; undefined for
   *  the plan. */
  given?: unknown;
};

/** One to measure, one to place, one more with what was measured or learned on
 *  the way, and one that finds nothing left to do. */
const MOST_JOBS = 4;

const NOTHING_DONE = "no Grid shape moved";

const additiveText = ({ otherAdditive }: OutsideMultiplier): string =>
  `${otherAdditive.toFixed(1)} percent points of the Additive part come from outside the Research grid`;

const samePlaces = (
  a: readonly GridShape[],
  b: readonly GridShape[]
): boolean =>
  a.length === b.length && a.every((place, i) => samePlace(place, b[i]!));

/** The multiplier outside a plan; null while the Additive part is not measured
 *  or no longer holds. */
export const outsideNow = (
  { shapes }: Memories,
  { character }: ResearchNow,
  account: ResearchAccount,
  multiplier: number | null
): OutsideMultiplier | null => {
  const { outside, measured } = outsideOf(
    account,
    multiplier,
    shapes.outside(character)
  );
  return measured ? outside : null;
};

/** What the Grid shapes need on the open Research screen. */
export const createShapeWork = (
  deps: ShapeWorkDeps,
  research: ResearchNow,
  check: ResearchCheck,
  /** A layout to play as it is; undefined for the plan. */
  given?: unknown
) => {
  const { log, now, plan, memories } = deps;
  const { character, accountWith } = research;
  const memory = memories.shapes;
  const layoutNow = research.layout;
  const accountNow = research.account;

  const askPlan = (
    multiplier: number | null,
    mayMeasure: boolean
  ): Promise<ShapeJob> => {
    const { shapes, offeredAgain } = layoutNow();
    const undone = memory.undone(character, now());
    return plan({
      job: "shapes",
      account: accountNow(),
      shapes,
      offeredAgain,
      multiplier,
      known: memory.outside(character),
      mayMeasure,
      layout:
        given === undefined
          ? undone && { places: undone, given: false }
          : { places: given as Point[], given: true },
    });
  };

  const player = createShapePlayer(deps);
  /** Presses each move needed, by shape, in order. */
  const presses = new Map<number, number[]>();
  /** Moves of the job not made yet, for the log. */
  let movesLeft = 0;
  /** Grid shapes brought to where they should be. */
  const moved = new Set<number>();

  /** `inSave`: a newer Save showed it, so there is none to wait for. */
  type Failure = MoveFailure & { inSave?: true };

  type Played =
    | {
        ok: true;
        total: Total;
        /** The last states that fit what was read. */
        possible: number[];
        /** The Additive part was measured on the way. */
        learned: boolean;
      }
    | MoveFailure;

  const playJob = async (
    { moves }: ShapeJob,
    multiplier: number | null
  ): Promise<Played> => {
    let outside = outsideNow(memories, research, accountNow(), multiplier);
    let learned = false;
    let possible = [0];
    let account = accountNow();
    let total: Total =
      multiplier === null ? "short" : multiplier * lensSum(account).value;
    movesLeft = moves.length;
    await player.openShapes();
    for (const [i, move] of moves.entries()) {
      log("info", `move ${i + 1} of ${moves.length}: ${moveText(move)}`);
      const { shapes, owners, offeredAgain } = layoutNow();
      const doubt = () =>
        memory.moved(character, { shapes, owners, offeredAgain }, now(), false);
      doubt();
      const result = await player
        .play({
          shapes,
          move,
          before: possible,
          rateOf: (of) =>
            outside === null || multiplier === null
              ? null
              : Math.round(expPerHour(accountWith(of), outside).value),
        })
        .catch((error: unknown) => {
          // Only a Save after the last input tells.
          doubt();
          throw error;
        });
      presses.set(move.shape, [
        ...(presses.get(move.shape) ?? []),
        result.presses,
      ]);
      if (!result.ok) {
        doubt();
        return {
          ...result,
          reason: `${result.reason}. Research level ${account.level}, ${outside === null ? "the Additive part is not measured" : additiveText(outside)}`,
        };
      }
      ({ possible } = result);
      movesLeft--;
      const state = move.states[possible[0]!]!;
      memory.moved(
        character,
        {
          shapes: result.shapes,
          owners: state.owners,
          offeredAgain: state.offeredAgain,
        },
        now(),
        // Several states can give one rate: then only a Save tells.
        result.total !== "short" && possible.length === 1
      );
      if (
        move.states.length > 1 &&
        possible.length === 1 &&
        state.passedBefore !== null
      ) {
        log(
          "info",
          `the rate shows that the game made ${state.passedBefore ? "a" : "no"} pass at the old place before the drag`
        );
      }
      const after = accountNow();
      if (
        outside === null &&
        possible.length === 1 &&
        typeof total === "number" &&
        typeof result.total === "number"
      ) {
        const measured = outsideFromRates(
          { account, perHour: total },
          { account: after, perHour: result.total }
        );
        if (measured !== null) {
          outside = measured;
          learned = true;
          memory.measured(character, measured, now());
          log(
            "info",
            `the Additive part is measured, from ${digits(total)} to ${digits(result.total)} EXP per hour: ${additiveText(measured)}`
          );
        }
      }
      account = after;
      ({ total } = result);
    }
    return { ok: true, total, possible, learned };
  };

  /** With the total too short to check by, only a Save tells the owners. */
  const seeInSave = async (
    job: ShapeJob,
    possible: readonly number[]
  ): Promise<Failure | null> => {
    log(
      "info",
      "the screen cannot tell which Grid squares each shape has: wait for a Save that shows them"
    );
    const expected = {
      shapes: layoutNow().shapes,
      owners: possible.map((i) => job.moves.at(-1)!.states[i]!.owners),
    };
    if (!(await check.newerSave(memory.shownFrom(character)))) {
      throw new Error(
        "no Save showed the moves in 5 minutes: the Grid shapes stay as they are"
      );
    }
    return isExpected(expected)
      ? null
      : {
          ok: false,
          reason: "the Save does not show the Grid shapes as they were put",
          expected,
          sameFrames: false,
          presses: 0,
          inSave: true,
        };
  };

  /** Whether the last Save shows what a move should have done. */
  const isExpected = ({ shapes, owners }: MoveFailure["expected"]): boolean =>
    samePlaces(research.saved().shapes, shapes) &&
    owners.some((of) =>
      research
        .saved()
        .account.squares.every(
          ({ level, shape }, i) => level < 1 || shape === of[i]
        )
    );

  const placeAll = async (
    shown: number | null,
    mayMeasure: boolean
  ): Promise<{ ok: true } | Failure> => {
    let multiplier = shown;
    let measures = mayMeasure;
    const takeRate = (total: Total): number | null =>
      total === null ? null : check.takeRate(total);
    for (let jobs = 0; jobs < MOST_JOBS; jobs++) {
      const job = await askPlan(multiplier, measures);
      measures = false;
      if (job.moves.length === 0) {
        memory.finished(character);
        log("info", "every Grid shape is where the plan wants it");
        return { ok: true };
      }
      const isMeasuring = job.kind === "measure";
      const undone = memory.undone(character, now());
      // Also while measuring: a stopped Run leaves a shape out of its place.
      memory.startsOn(character, job.places, now());
      if (isMeasuring) {
        log(
          "info",
          "the Additive part is not known: move one Grid shape away and back to measure it"
        );
      }
      const played = await playJob(job, multiplier);
      if (!played.ok) {
        return played;
      }
      if (typeof played.total !== "number") {
        const failed = await seeInSave(job, played.possible);
        if (failed !== null) {
          return failed;
        }
      }
      multiplier = takeRate(played.total);
      if (!isMeasuring) {
        for (const { shape } of job.moves) {
          moved.add(shape);
        }
      }
      if (isMeasuring) {
        if (undone === null) {
          memory.finished(character);
        } else {
          memory.startsOn(character, undone, now());
        }
        continue;
      }
      const planned = played.possible.filter((i) => job.planned.includes(i));
      const isPlanned = planned.length > 0;
      if (isPlanned && planned.length < played.possible.length) {
        log(
          "info",
          "the rate does not tell which shape has a shared square without EXP: the next Save shows it"
        );
      }
      if (isPlanned || job.planned.length === 0) {
        memory.finished(character);
        if (!played.learned) {
          log(
            "info",
            `every Grid shape is in its place${typeof played.total === "number" ? `: ${digits(played.total)} EXP per hour` : ""}${isPlanned ? "" : ". No order found gives every shared square to the shape with the larger bonus"}`
          );
          return { ok: true };
        }
      } else {
        log(
          "info",
          "a shared Grid square went to another shape than planned: plan its way again"
        );
      }
    }
    memory.finished(character);
    log(
      "warn",
      `the Grid shapes stay as they are after ${MOST_JOBS} plans: some shared squares have another shape than planned`
    );
    return { ok: true };
  };

  /** Finds out from a newer Save what the game has, once a Run. */
  const recover = async (
    failed: Failure,
    before: OutsideMultiplier | null
  ): Promise<{ multiplier: number | null; off: FormulaOff | null }> => {
    log(
      "warn",
      `${failed.reason}${failed.inSave ? "" : ": wait for a Save written after the last move, at most 5 minutes"}`
    );
    if (
      !failed.inSave &&
      !(await check.newerSave(memory.shownFrom(character)))
    ) {
      throw new Error(
        `${failed.reason}, and no newer Save came in 5 minutes: the Grid shapes stay as they are`
      );
    }
    const isPlanned = isExpected(failed.expected);
    if (isPlanned) {
      if (failed.sameFrames) {
        throw new FrozenFrames(
          "the Frame stays byte-identical after a Grid shape move a newer Save shows"
        );
      }
      const { missing } = expPerHour(accountNow(), {
        otherAdditive: 0,
        otherFactors: 1,
      });
      memory.doubted(character);
      log(
        "warn",
        `the Save shows the Grid shapes as planned, so the formula is off: the layout stays, and the rate on screen is taken${missing.length > 0 ? `. Counted as 0: ${missing.join(", ")}` : ""}`
      );
    } else {
      log("info", "plan again from the Grid shapes in the newer Save");
    }
    const total = await check.readTotal(null);
    return {
      multiplier: check.takeRate(total),
      off:
        isPlanned && before !== null
          ? formulaOff(expPerHour(accountNow(), before).value, total)
          : null,
    };
  };

  /** One Grid shape goes away and back for the Additive part, and nothing is
   *  placed. */
  const measure = async (multiplier: number): Promise<void> => {
    const job = await askPlan(multiplier, true);
    if (job.kind !== "measure") {
      return;
    }
    log(
      "info",
      "the Additive part is not known: move one Grid shape away and back to measure it"
    );
    const { shapes } = layoutNow();
    // A stopped Run leaves a shape out of its place.
    memory.startsOn(character, shapes, now());
    const played = await playJob(job, multiplier);
    if (!played.ok) {
      const { off } = await recover(played, null);
      throw new Error(
        `${played.reason}: the Additive part stays unknown${off === null ? "" : ", and the formula is off"}`
      );
    }
    if (played.total !== null) {
      check.takeRate(played.total);
    }
    memory.finished(character);
  };

  return {
    left: (): string =>
      movesLeft > 0
        ? `${movesLeft} moves of the plan are left: the next Run goes on from there`
        : "",
    askPlan,
    measure,
    moved: (): number => moved.size,
    /** Places the layout, with the total rate on screen before it. */
    place: async (
      total: Exclude<Total, null>,
      mayMeasure: boolean
    ): Promise<Placed> => {
      const multiplier = check.takeRate(total);
      const before = outsideNow(memories, research, accountNow(), multiplier);
      // From 1e9 up the screen is too short to measure by.
      const placed = await placeAll(
        multiplier,
        mayMeasure && multiplier !== null
      );
      if (placed.ok) {
        return { moved: moved.size, off: null };
      }
      const { multiplier: then, off } = await recover(placed, before);
      if (off !== null) {
        memory.finished(character);
        return { moved: moved.size, off };
      }
      const again = await placeAll(then, false);
      if (!again.ok) {
        throw new ScreenDisagrees(
          `${again.reason}, after a second plan: the Grid shapes stay as they are`
        );
      }
      return { moved: moved.size, off: null };
    },
    /** For the log: how often the game took one press (#399). */
    logPresses: (): void => {
      if (presses.size > 0) {
        const each = [...presses]
          .map(([shape, counts]) => `${shapeName(shape)} ${counts.join(", ")}`)
          .join("; ");
        log("info", `presses of ${SETTLE_MS} ms each move needed: ${each}`);
      }
    },
  };
};

export const runShapes = async (deps: ShapesDeps): Promise<void> => {
  const { log, now, given, memories } = deps;
  const memory = memories.shapes;
  const research = researchNow(deps);
  if (typeof research === "string") {
    log("warn", `${NOTHING_DONE}: ${research}`);
    return;
  }
  const { character } = research;
  let reopen = async (): Promise<void> => {};
  const check = createResearchCheck(deps, research, {
    reopen: () => reopen(),
    nothingDone: "no Grid shape was moved",
  });
  const work = createShapeWork(deps, research, check, given);

  const nothingToDo = async (): Promise<string | null> => {
    const owns = research.saved().shapes.length;
    if (owns === 0) {
      return "no Grid shape is owned yet, the first normally comes at Research level 20";
    }
    if (given !== undefined) {
      const fault = layoutFault(given, owns);
      if (fault !== null) {
        return `the layout given cannot be played: ${fault}`;
      }
    }
    if (openWorlds(research.saved().whereabouts) < RESEARCH_WORLD) {
      return "World 7 is not open to the active character";
    }
    const looked = memory.looked(character, now());
    // Only the screen tells whether the Additive part still holds.
    if (looked === null || !research.isSure()) {
      return null;
    }
    const { moves } = await work.askPlan(
      memories.lenses.multiplier(character, research.account()),
      !looked.isShort
    );
    if (moves.length > 0) {
      return null;
    }
    memory.finished(character);
    return "every Grid shape is where the plan wants it, by the last Save";
  };
  const reason = await nothingToDo();
  if (reason !== null) {
    log("info", `${NOTHING_DONE}: ${reason}`);
    return;
  }

  try {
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
        // Before the shapes mode, which hides the Points left.
        const { total } = await check.makeSure({ withPanels: false });
        await work.place(total, true);
      }
    );
    if (stays !== null) {
      log("warn", `${NOTHING_DONE}: ${stays}`);
    }
  } finally {
    work.logPresses();
  }
};
