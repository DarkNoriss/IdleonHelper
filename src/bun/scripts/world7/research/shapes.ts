// The `shapes` mode (#415): moves the Grid shapes once. It takes the active
// character to the World 7 town, opens the Research screen, makes sure the
// Save is true, measures the Additive part when it is not known, plays the
// plan's moves with a check after each, and brings the character back. How it
// reads the Save and the screen at the start repeats the `lenses` mode (#411).

import { parseResearch } from "../../../../parsers/research";
import { parseWhereabouts } from "../../../../parsers/whereabouts";
import {
  outsideFromRates,
  outsideOf,
} from "../../../../shared/research/additive-part";
import { agrees, totalRate } from "../../../../shared/research/lens-job";
import {
  expPerHour,
  lensSum,
  type OutsideMultiplier,
  owned,
  type ResearchAccount,
} from "../../../../shared/research/rules";
import { savedAccountOf } from "../../../../shared/research/saved-account";
import {
  layoutFault,
  ownedShapes,
  type Owners,
  type ShapeJob,
  type ShapeJobRequest,
  withOwners,
} from "../../../../shared/research/shape-job";
import { samePlace } from "../../../../shared/research/shape-moves";
import type { Point } from "../../../../shared/research/tables";
import { openWorlds } from "../../../../shared/research/trip";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { GridShape, Lens } from "../../../../types/research";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { FrozenFrames } from "../../_shared/back-off";
import { type LensMemory, SAVE_TRAVEL_MS } from "./lens-memory";
import { readLevel, readLine, readPoints } from "./research-screen";
import type { ShapeMemory } from "./shape-memory";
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

export type ShapesDeps = VisitDeps & {
  save: RunSave;
  memory: ShapeMemory;
  /** Where the Lenses are, and the rate last read on screen. */
  lenses: LensMemory;
  /** Plans off the Bun main thread (ADR 0014). */
  plan: (request: ShapeJobRequest) => Promise<ShapeJob>;
  /** A layout to play as it is, from the dev command server; undefined for
   *  the plan. */
  given?: unknown;
};

type Known = {
  character: number;
  account: ResearchAccount;
  lenses: Lens[];
  /** Where the owned Grid shapes lie. */
  shapes: GridShape[];
  whereabouts: Whereabouts;
};

/** One to measure, one to place, one more with what was measured or learned on
 *  the way, and one that finds nothing left to do. */
const MOST_JOBS = 4;
const RATE_POLL_MS = 150;
const RATE_SHOWS_MS = 2000;

const NOTHING_DONE = "no Grid shape moved";

/** What the Save holds, or why it is not enough. A few milliseconds' work:
 *  only Research and the whereabouts keys are parsed. */
const knownFrom = ({ save }: SaveSnapshot): Known | string => {
  const research = parseResearch(save);
  if (research === null) {
    return "the Save holds no Research";
  }
  const saved = savedAccountOf(research);
  const whereabouts = parseWhereabouts(save);
  if (saved === null || whereabouts === null) {
    return "the Save does not say which character is active, or where";
  }
  return {
    character: saved.character,
    account: saved.account,
    lenses: research.lenses,
    shapes: research.shapes.slice(0, ownedShapes(saved.account)),
    whereabouts,
  };
};

const additiveText = ({ otherAdditive }: OutsideMultiplier): string =>
  `${otherAdditive.toFixed(1)} percent points of the Additive part come from outside the Research grid`;

const samePlaces = (
  a: readonly GridShape[],
  b: readonly GridShape[]
): boolean =>
  a.length === b.length && a.every((place, i) => samePlace(place, b[i]!));

export const runShapes = async (deps: ShapesDeps): Promise<void> => {
  const { game, save, memory, lenses, plan, log, wait, now, given } = deps;
  const startedAt = now();

  const first = save.latest();
  const start =
    first === null ? "no Save yet, sign in to sync one" : knownFrom(first);
  if (first === null || typeof start === "string") {
    log("warn", `${NOTHING_DONE}: ${String(start)}`);
    return;
  }
  let builtAt = lenses.builtAt(first);
  let known = start;
  const { character } = start;

  // ── What is known now ────────────────────────────────────────────────────

  const layoutNow = () =>
    memory.layout(character, {
      shapes: known.shapes,
      squares: known.account.squares,
      builtAt,
    });
  const lensesNow = () =>
    lenses.lenses(character, {
      lenses: known.lenses,
      builtAt,
    });
  const accountWith = (owners: Owners): ResearchAccount => ({
    ...known.account,
    lenses: lensesNow().lenses,
    squares: withOwners(known.account.squares, owners),
  });
  const accountNow = (): ResearchAccount => accountWith(layoutNow().owners);
  /** The multiplier outside a plan, null while the Additive part is not
   *  measured or no longer holds. */
  const outsideNow = (
    account: ResearchAccount,
    multiplier: number | null
  ): OutsideMultiplier | null => {
    const { outside, measured } = outsideOf(
      account,
      multiplier,
      memory.outside(character)
    );
    return measured ? outside : null;
  };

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

  const nothingToDo = async (): Promise<string | null> => {
    if (known.shapes.length === 0) {
      return "no Grid shape is owned yet, the first normally comes at Research level 20";
    }
    if (given !== undefined) {
      const fault = layoutFault(given, known.shapes.length);
      if (fault !== null) {
        return `the layout given cannot be played: ${fault}`;
      }
    }
    if (openWorlds(known.whereabouts) < RESEARCH_WORLD) {
      return "World 7 is not open to the active character";
    }
    const looked = memory.looked(character, now());
    // Only the screen tells whether the Additive part still holds.
    if (looked === null || !layoutNow().sure || !lensesNow().sure) {
      return null;
    }
    const { moves } = await askPlan(
      lenses.multiplier(character, accountNow()),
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

  const newerSave = async (
    after: number,
    timeoutMs: number
  ): Promise<boolean> => {
    const deadline = now() + timeoutMs;
    const from = Math.max(after, builtAt);
    for (let since = from; now() < deadline;) {
      const newer = await save.waitForNewer(since, {
        timeoutMs: deadline - now(),
      });
      if (newer === null) {
        return false;
      }
      since = newer.receivedAt;
      // One built again from the same game data, or from the cache, shows
      // nothing new.
      const newerBuiltAt = lenses.builtAt(newer);
      if (newerBuiltAt <= from) {
        continue;
      }
      const read = knownFrom(newer);
      if (typeof read === "string") {
        continue;
      }
      if (read.character !== character) {
        throw new Error("another character is active now");
      }
      builtAt = newerBuiltAt;
      known = read;
      return true;
    }
    return false;
  };

  // ── On the Research screen ───────────────────────────────────────────────

  /** Set once the Research screen is open. */
  let reopen = async (): Promise<void> => {};

  /** Waits for a newer Save with the Research screen open, and opens it anew.
   *  The game counts the Insight levels and the finds only then: one gained
   *  since is in the Save and not in the rate (seen live, #415). */
  const newerSaveOnScreen = async (after: number): Promise<boolean> => {
    if (!(await newerSave(after, CLOUD_WRITE_INTERVAL_MS))) {
      return false;
    }
    await reopen();
    return true;
  };

  /** The total rate; "short" from 1e9 up. */
  const readTotal = async (
    expected: number | null
  ): Promise<Exclude<Total, null>> => {
    const end = now() + RATE_SHOWS_MS;
    for (;;) {
      const { value, short } = await readLine(game, "total");
      const isIt =
        value === null ? short : expected === null || agrees(value, expected);
      if (isIt || now() >= end) {
        if (value === null && !short) {
          throw new Error(
            "the total rate on the Research screen does not read"
          );
        }
        return value ?? "short";
      }
      await wait(RATE_POLL_MS);
    }
  };

  /** Whether the screen shows the account of the Save; one warning line for
   *  each difference. */
  const isAsSaved = async (): Promise<{
    total: Total;
    levelAgrees: boolean;
    allAgree: boolean;
  }> => {
    const account = accountNow();
    const level = await readLevel(game);
    const levelAgrees = level === null || level === account.level;
    if (!levelAgrees) {
      log(
        "warn",
        `the Research level: predicted ${account.level}, read ${level}`
      );
    }
    const { value, missing } = owned(account);
    const points = await readPoints(game);
    const pointsAgree =
      points === null || missing.length > 0 || points === value.pointsLeft;
    if (!pointsAgree) {
      log(
        "warn",
        `the Research Points left: predicted ${value.pointsLeft}, read ${points}`
      );
    }
    for (const [name, read] of [
      ["level", level],
      ["Points left", points],
    ] as const) {
      if (read === null) {
        log("warn", `the Research ${name} on screen: no number read`);
      }
    }
    const multiplier = lenses.multiplier(character, account);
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
        `the total rate reads ${digits(total)}, and no earlier Run says what it should be`
      );
    } else if (!rateAgrees) {
      log(
        "warn",
        `the total rate: predicted ${digits(predicted)}, read ${digits(total)}`
      );
    }
    return {
      total,
      levelAgrees,
      allAgree: levelAgrees && pointsAgree && rateAgrees,
    };
  };

  /** Keeps a rate read with the Lenses and the Grid shapes where they are now;
   *  the multiplier it shows, null when it is too short. */
  const takeRate = (total: Total): number | null => {
    if (total === null) {
      return null;
    }
    memory.looks(character, now(), total === "short");
    if (total === "short") {
      return null;
    }
    const account = accountNow();
    lenses.readRate(character, account, total, now());
    const sum = lensSum(account).value;
    return sum > 0 && total > 0 ? total / sum : null;
  };

  const shownFrom = (): number =>
    Math.max(memory.shownFrom(character), lenses.shownFrom(character));

  /** Makes sure where everything lies; the multiplier on screen. */
  const checkStart = async (): Promise<number | null> => {
    let seen = await isAsSaved();
    const isSure = layoutNow().sure && lensesNow().sure;
    if (!isSure) {
      log("info", "the last Run ended in the middle of a move");
    }
    if (!seen.allAgree || !isSure) {
      log(
        "info",
        "wait for a newer Save, at most 5 minutes: nothing moves before it"
      );
      const after = Math.max(startedAt + SAVE_TRAVEL_MS, shownFrom());
      if (!(await newerSaveOnScreen(after))) {
        throw new Error(
          "no newer Save came in 5 minutes, so no Grid shape was moved"
        );
      }
      seen = await isAsSaved();
      if (!seen.levelAgrees) {
        throw new Error(
          "the Research level on screen is not the newer Save's either"
        );
      }
      if (!seen.allAgree && seen.total !== "short") {
        log(
          "info",
          "the newer Save shows where the Grid shapes are: take the rate on screen"
        );
      }
    }
    return takeRate(seen.total);
  };

  // ── The moves ────────────────────────────────────────────────────────────

  const player = createShapePlayer(deps);
  /** Presses each move needed, by shape, in order. */
  const presses = new Map<number, number[]>();
  /** Moves of the job not made yet, for the log. */
  let movesLeft = 0;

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
    let outside = outsideNow(accountNow(), multiplier);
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
    if (!(await newerSaveOnScreen(memory.shownFrom(character)))) {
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
    samePlaces(known.shapes, shapes) &&
    owners.some((of) =>
      known.account.squares.every(
        ({ level, shape }, i) => level < 1 || shape === of[i]
      )
    );

  type Placed = { ok: true } | Failure;

  const placeAll = async (
    shown: number | null,
    mayMeasure: boolean
  ): Promise<Placed> => {
    let multiplier = shown;
    let measures = mayMeasure;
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
  const recover = async (failed: Failure): Promise<number | null> => {
    log(
      "warn",
      `${failed.reason}${failed.inSave ? "" : ": wait for a Save written after the last move, at most 5 minutes"}`
    );
    if (
      !failed.inSave &&
      !(await newerSaveOnScreen(memory.shownFrom(character)))
    ) {
      throw new Error(
        `${failed.reason}, and no newer Save came in 5 minutes: the Grid shapes stay as they are`
      );
    }
    if (isExpected(failed.expected)) {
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
    return takeRate(await readTotal(null));
  };

  const work = async (openAnew: () => Promise<void>): Promise<void> => {
    reopen = openAnew;
    // Before the shapes mode, which hides the Points left.
    const multiplier = await checkStart();
    // From 1e9 up the screen is too short to measure by.
    const placed = await placeAll(multiplier, multiplier !== null);
    if (placed.ok) {
      return;
    }
    const again = await placeAll(await recover(placed), false);
    if (!again.ok) {
      throw new Error(
        `${again.reason}, after a second plan: the Grid shapes stay as they are`
      );
    }
  };

  try {
    await visitResearch(deps, {
      character,
      whereabouts: () => known.whereabouts,
      newerSave: (timeoutMs) => newerSave(builtAt, timeoutMs),
      nothingDone: NOTHING_DONE,
      left: () =>
        movesLeft > 0
          ? `${movesLeft} moves of the plan are left: the next Run goes on from there`
          : "",
      work,
    });
  } finally {
    if (presses.size > 0) {
      const each = [...presses]
        .map(([shape, counts]) => `${shapeName(shape)} ${counts.join(", ")}`)
        .join("; ");
      log("info", `presses of ${SETTLE_MS} ms each move needed: ${each}`);
    }
  }
};
