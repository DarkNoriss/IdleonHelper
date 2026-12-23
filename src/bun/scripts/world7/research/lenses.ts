// The `lenses` mode (#411): places the Lenses once. It takes the active
// character to the World 7 town, opens the Research screen, makes sure the
// Save is true, plays the plan's drags with a check after each, reads the
// rate they give, and brings the character back.
//
// The plan is the one-use one (ADR 0056): today's EXP per hour never drops.

import { parseResearch } from "../../../../parsers/research";
import { parseWhereabouts } from "../../../../parsers/whereabouts";
import { errorMessage } from "../../../../shared/error-message";
import {
  agrees,
  insightRate,
  type LensJob,
  type LensJobRequest,
  MOST_DIGITS,
  panelSum,
  totalRate,
} from "../../../../shared/research/lens-job";
import type { LensStep } from "../../../../shared/research/lens-moves";
import {
  insightPerHour,
  lensesPerObservation,
  lensSum,
  owned,
  type ResearchAccount,
} from "../../../../shared/research/rules";
import { savedAccountOf } from "../../../../shared/research/saved-account";
import { OBSERVATIONS } from "../../../../shared/research/tables";
import { NO_TRIP_TEXT, openWorlds } from "../../../../shared/research/trip";
import { townOf } from "../../../../shared/research/world-map";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { Lens } from "../../../../types/research";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { Game } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { FrozenFrames } from "../../_shared/back-off";
import { readAuto } from "../../game-nav/auto";
import { teleportTo, type Teleporter } from "../../game-nav/teleport";
import {
  type AwayLog,
  bringBack,
  findHome,
  keepAuto,
  mapName,
  NEWER_SAVE_MS,
} from "./away";
import { type LensMemory, SAVE_TRAVEL_MS } from "./lens-memory";
import {
  createPlayer,
  readRate,
  type StepFailure,
  stepText,
} from "./lens-player";
import {
  findDesk,
  isResearchOpen,
  readLevel,
  readPoints,
} from "./research-screen";

export type LensesDeps = {
  game: Game;
  save: RunSave;
  memory: LensMemory;
  /** Plans off the Bun main thread (ADR 0014). */
  plan: (request: LensJobRequest) => Promise<LensJob>;
  log: AwayLog;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
  /** Closes whatever panel or message is open. */
  clearScreen: () => Promise<void>;
};

const TOWN_WORLD = 7;
const OPEN_TRIES = 3;
const DESK_POLL_MS = 500;
const DESK_POLLS = 10;

type Known = {
  character: number;
  account: ResearchAccount;
  lenses: Lens[];
  whereabouts: Whereabouts;
};

/** Ends the Run as failed, once the character is back. */
class LensesFailed extends Error {}

/** Until when a Save can show what was done in the game: when it was built, not
 *  received, since an old one can be received again hours later (#408). 0 for
 *  one from the cache, whose age is not known. */
const builtAt = ({
  lastUpdated,
  receivedAt,
  fromCache,
}: SaveSnapshot): number => (fromCache ? 0 : (lastUpdated ?? receivedAt));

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
    whereabouts,
  };
};

const sameLenses = (a: readonly Lens[], b: readonly Lens[]): boolean => {
  const places = (list: readonly Lens[]) =>
    list
      .map(({ kind, observation }) => `${kind} ${observation}`)
      .sort()
      .join();
  return places(a) === places(b);
};

const lensesOwned = (account: ResearchAccount): number =>
  Object.values(owned(account).value.lenses).reduce((sum, n) => sum + n, 0);

const digits = (value: number): string =>
  Math.round(value).toLocaleString("en-US");

export const runLenses = async (deps: LensesDeps): Promise<void> => {
  const { game, save, memory, plan, log, wait, now, clearScreen } = deps;
  const startedAt = now();

  const first = save.latest();
  const start =
    first === null ? "no Save yet, sign in to sync one" : knownFrom(first);
  if (first === null || typeof start === "string") {
    log("warn", `no Lens moved: ${String(start)}`);
    return;
  }
  let snapshot = first;
  let known = start;
  const { character } = start;

  /** Where the Lenses are, by the Save or by what this Script did since. */
  const lensesNow = () =>
    memory.lenses(character, {
      lenses: known.lenses,
      builtAt: builtAt(snapshot),
    });
  const accountNow = (): ResearchAccount => ({
    ...known.account,
    lenses: lensesNow().lenses,
  });
  /** Lenses the account has earned and the Save lacks: the game gives them
   *  their kind when the Research screen opens. */
  const lensesWaiting = (): number =>
    Math.max(0, lensesOwned(known.account) - known.lenses.length);

  /** Whether there is a reason to stay; null when there may be work. */
  const nothingToDo = async (): Promise<string | null> => {
    if (!known.account.observations.some(({ found }) => found)) {
      return "no Observation is found yet, so there is no place for a Lens";
    }
    if (openWorlds(known.whereabouts) < TOWN_WORLD) {
      return "World 7 is not open to the active character";
    }
    const { lenses, sure } = lensesNow();
    if (!sure || lensesWaiting() > 0) {
      return null;
    }
    const hasSteps = async (): Promise<boolean> => {
      const { steps } = await plan({
        account: known.account,
        lenses,
        multiplier: null,
        layout: memory.undone(character, now()),
      });
      return steps.length > 0;
    };
    if (await hasSteps()) {
      return null;
    }
    // What an earlier Run left undone lies by now: plan anew.
    if (memory.undone(character, now()) !== null) {
      memory.finished(character);
      if (await hasSteps()) {
        return null;
      }
    }
    return "every Lens is where the plan wants it, by the last Save";
  };
  const reason = await nothingToDo();
  if (reason !== null) {
    log("info", `no Lens moved: ${reason}`);
    return;
  }

  const newerSave = async (
    after: number,
    timeoutMs: number
  ): Promise<boolean> => {
    const deadline = now() + timeoutMs;
    const from = Math.max(after, builtAt(snapshot));
    for (let since = from; now() < deadline;) {
      const newer = await save.waitForNewer(since, {
        timeoutMs: deadline - now(),
      });
      if (newer === null) {
        return false;
      }
      since = newer.receivedAt;
      if (builtAt(newer) <= from) {
        continue;
      }
      const read = knownFrom(newer);
      if (typeof read === "string") {
        continue;
      }
      if (read.character !== character) {
        throw new LensesFailed("another character is active now");
      }
      snapshot = newer;
      known = read;
      return true;
    }
    return false;
  };

  const teleporter: Teleporter = {
    game,
    wait,
    now,
    clearScreen,
    worlds: openWorlds(known.whereabouts),
  };

  // ── On the Research screen ───────────────────────────────────────────────

  const openResearch = async (): Promise<void> => {
    for (let tries = 0; tries < OPEN_TRIES; tries++) {
      await clearScreen();
      let desk = await findDesk(game);
      for (let polls = 0; desk === null && polls < DESK_POLLS; polls++) {
        await wait(DESK_POLL_MS);
        desk = await findDesk(game);
      }
      if (desk === null) {
        continue;
      }
      await game.click(desk);
      for (let polls = 0; polls < DESK_POLLS; polls++) {
        await wait(DESK_POLL_MS);
        if (await isResearchOpen(game)) {
          return;
        }
      }
    }
    throw new LensesFailed(
      "the Research screen did not open: its desk is not in view, or takes no click"
    );
  };

  /** The total rate; null when it is 1e9 or more, which the game writes
   *  short. */
  const readTotal = async (expected: number | null): Promise<number | null> => {
    const { value, short } = await readRate(deps, "total", null, expected);
    if (value !== null) {
      return value;
    }
    if (short) {
      return null;
    }
    throw new LensesFailed(
      "the total rate on the Research screen does not read"
    );
  };

  /** Whether every Observation with an Optical Monocle earns its Insight. */
  const isInsightAsSaved = async (multiplier: number): Promise<boolean> => {
    const account = accountNow();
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
      const { value } = await readRate(deps, "insight", observation, predicted);
      if (value === null || !agrees(value, predicted)) {
        agree = false;
        log(
          "warn",
          `the Insight rate of ${OBSERVATIONS[observation]!.name}: predicted ${digits(predicted)}, read ${value === null ? "no number" : digits(value)}`
        );
      }
    }
    return agree;
  };

  /** Whether the screen shows the account of the Save; one warning line for
   *  each difference. */
  const isAsSaved = async (): Promise<{
    total: number | null;
    levelAgrees: boolean;
    allAgree: boolean;
  }> => {
    const { account } = known;
    const level = await readLevel(game);
    const levelAgrees = level === null || level === account.level;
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
    const pointsAgree =
      points === null || missing.length > 0 || points === value.pointsLeft;
    if (points === null) {
      log("warn", "the Research Points left on screen do not read");
    } else if (!pointsAgree) {
      log(
        "warn",
        `the Research Points left: predicted ${value.pointsLeft}, read ${points}`
      );
    }
    const multiplier = memory.multiplier(character, account);
    const predicted =
      multiplier === null ? null : totalRate(accountNow(), multiplier);
    const total = await readTotal(predicted);
    const rateAgrees =
      total !== null && predicted !== null && agrees(total, predicted);
    if (total === null) {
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
    // Monocles do not touch the total rate, so their panels are read.
    const monoclesAgree =
      multiplier === null ||
      !rateAgrees ||
      (await isInsightAsSaved(multiplier));
    return {
      total,
      levelAgrees,
      allAgree: levelAgrees && pointsAgree && rateAgrees && monoclesAgree,
    };
  };

  /** Makes sure where the Lenses are and what the multiplier is. */
  const measure = async (): Promise<number | null> => {
    let seen = await isAsSaved();
    if (!lensesNow().sure) {
      log("info", "the last Run ended in the middle of a move");
    }
    if (lensesWaiting() > 0) {
      log("info", "the account has earned a Lens the Save does not show");
    }
    if (!seen.allAgree || !lensesNow().sure || lensesWaiting() > 0) {
      log(
        "info",
        "wait for a newer Save, at most 5 minutes: nothing moves before it"
      );
      // A Lens gets its kind when the screen opens, not when the Run starts.
      const changedAt = lensesWaiting() > 0 ? now() : startedAt;
      const after = Math.max(
        changedAt + SAVE_TRAVEL_MS,
        memory.shownFrom(character)
      );
      if (!(await newerSave(after, CLOUD_WRITE_INTERVAL_MS))) {
        throw new LensesFailed(
          "no newer Save came in 5 minutes, so no Lens was moved"
        );
      }
      seen = await isAsSaved();
      if (!seen.levelAgrees) {
        throw new LensesFailed(
          "the Research level on screen is not the newer Save's either"
        );
      }
      if (!seen.allAgree && seen.total !== null) {
        log(
          "info",
          "the newer Save shows where the Lenses are: take the rate on screen"
        );
      }
    }
    return takeRate(seen.total);
  };

  /** Keeps a rate read with the Lenses where they are now; returns the
   *  multiplier, null when no line gives it. */
  const takeRate = async (total: number | null): Promise<number | null> => {
    const account = accountNow();
    if (total === null) {
      return multiplierOfPanel(account);
    }
    memory.readRate(character, account, total, now());
    const sum = lensSum(account).value;
    return sum > 0 && total > 0 ? total / sum : null;
  };

  /** With the total too short to use, by the highest rate of one Observation
   *  that is still written in full. */
  const multiplierOfPanel = async (
    account: ResearchAccount
  ): Promise<number | null> => {
    const panels = account.observations
      .map((_, observation) => ({
        observation,
        sum: panelSum(account, observation),
      }))
      .filter(({ sum }) => sum > 0)
      .sort((a, b) => b.sum - a.sum);
    for (const { observation, sum } of panels) {
      const { value } = await readRate(deps, "research", observation, null);
      if (value !== null && value > 0) {
        return value / sum;
      }
    }
    return null;
  };

  /** Moves no line on screen could tell, until a Save shows them. */
  let untold: LensStep[] = [];
  /** Moves of the plan not made yet, for the log. */
  let movesLeft = 0;

  const player = createPlayer(deps, (lenses, sure) =>
    memory.dragged(character, lenses, now(), sure && untold.length === 0)
  );

  type Played = { ok: true } | StepFailure;

  /** Waits for a Save that shows the moves no line could tell; null when it
   *  shows them. */
  const seeUntold = async (lenses: Lens[]): Promise<StepFailure | null> => {
    log(
      "info",
      "the screen cannot tell every move: wait for a Save that shows them"
    );
    const came = await newerSave(
      memory.shownFrom(character),
      CLOUD_WRITE_INTERVAL_MS
    );
    if (came && sameLenses(known.lenses, lenses)) {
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
        on + stillOn.length >= lensesPerObservation(known.account.level))
    );
  };

  /** Plays the way to the layout. */
  const playPlan = async (multiplier: number | null): Promise<Played> => {
    untold = [];
    const job = await plan({
      account: known.account,
      lenses: lensesNow().lenses,
      multiplier,
      layout: memory.undone(character, now()),
    });
    if (job.steps.length === 0) {
      memory.finished(character);
      log("info", "every Lens is where the plan wants it");
      return { ok: true };
    }
    memory.startsOn(character, job.layout, now());
    let { lenses } = lensesNow();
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
      if (!result.told) {
        untold.push(step);
      }
    }
    const { rateAfter } = job;
    const isChecked = rateAfter !== null && rateAfter < MOST_DIGITS;
    const total = await readTotal(isChecked ? rateAfter : null);
    if (isChecked && (total === null || !agrees(total, rateAfter))) {
      return {
        ok: false,
        reason: `the total rate after the moves: predicted ${digits(rateAfter)}, read ${total === null ? "1e9 or more" : digits(total)}`,
        expected: lenses,
        sameFrames: false,
      };
    }
    if (untold.length > 0) {
      const failed = await seeUntold(lenses);
      if (failed !== null) {
        return failed;
      }
    }
    if (total !== null) {
      await takeRate(total);
    }
    memory.finished(character);
    log(
      "info",
      total === null
        ? "every Lens is in its place"
        : `every Lens is in its place: ${digits(total)} EXP per hour${job.rateNow === null ? "" : `, ${digits(job.rateNow)} before`}`
    );
    return { ok: true };
  };

  /** Finds out from a newer Save what the game has, once a Run. */
  const recover = async (failed: StepFailure): Promise<number | null> => {
    log(
      "warn",
      `${failed.reason}: wait for a Save written after the last move, at most 5 minutes`
    );
    if (
      !(await newerSave(memory.shownFrom(character), CLOUD_WRITE_INTERVAL_MS))
    ) {
      throw new LensesFailed(
        `${failed.reason}, and no newer Save came in 5 minutes: the Lenses stay as they are`
      );
    }
    if (sameLenses(known.lenses, failed.expected)) {
      if (failed.sameFrames) {
        throw new FrozenFrames(
          "the Frame stays byte-identical after a Lens move a newer Save shows"
        );
      }
      const account = accountNow();
      const zeros = new Set([
        ...lensSum(account).missing,
        ...insightPerHour(account).missing,
      ]);
      log(
        "warn",
        `the Save shows the Lenses as planned, so the formula is off: the layout stays, and the rate on screen is taken${zeros.size > 0 ? `. Counted as 0: ${[...zeros].join(", ")}` : ""}`
      );
    } else {
      log("info", "plan again from the Lenses in the newer Save");
    }
    return takeRate(await readTotal(null));
  };

  const placeLenses = async (): Promise<void> => {
    await openResearch();
    const played = await playPlan(await measure());
    if (played.ok) {
      return;
    }
    const again = await playPlan(await recover(played));
    if (!again.ok) {
      throw new LensesFailed(
        `${again.reason}, after a second plan: the Lenses stay as they are`
      );
    }
  };

  // ── There and back ───────────────────────────────────────────────────────

  const home = await findHome({
    teleporter,
    log,
    savedMap: () => known.whereabouts.currentMap,
    newerSave: async () => {
      const came = await newerSave(builtAt(snapshot), NEWER_SAVE_MS);
      teleporter.worlds = openWorlds(known.whereabouts);
      return came;
    },
  });
  if (home === null) {
    log(
      "warn",
      "no Lens moved: which map the character is on is not certain, so it could not be brought back"
    );
    return;
  }
  const town = townOf(TOWN_WORLD);
  const { carriesTeleportBane, isInForm } = known.whereabouts;
  if (home.map !== town && (carriesTeleportBane || isInForm)) {
    log(
      "warn",
      `no Lens moved: ${NO_TRIP_TEXT[carriesTeleportBane ? "teleport-bane" : "in-form"]}`
    );
    return;
  }
  /** Where the Run ends. */
  const end = home.hasPoint ? home.map : town;
  if (!home.hasPoint) {
    log(
      "warn",
      `${mapName(home.map)} is not a map the world map can teleport to: the character ends in ${mapName(end)}`
    );
  }

  const autoBefore = await readAuto(game);
  let at = home.map;
  /** For the log, also while it is between two maps. */
  let place = mapName(at);
  /** From the first TELEPORT on, whether or not it was seen to work. */
  let hasLeft = false;

  const goHome = async (): Promise<void> => {
    await clearScreen();
    if (hasLeft) {
      place = `${mapName(at)} or ${mapName(end)}`;
      await bringBack(teleporter, log, { to: end, from: at, auto: autoBefore });
      at = end;
      place = mapName(at);
    }
    await keepAuto(deps, autoBefore);
  };

  try {
    try {
      await keepAuto(deps, "off");
      if (at !== town) {
        log("info", `go to ${mapName(town)}`);
        place = `${mapName(at)} or ${mapName(town)}`;
        hasLeft = true;
        const went = await teleportTo(teleporter, town);
        if (went === "closed" || went === "stayed") {
          throw new LensesFailed(
            `TELEPORT did not take the character to ${mapName(town)}`
          );
        }
        at = town;
        place = mapName(at);
        await keepAuto(deps, "off");
      }
      await placeLenses();
    } catch (error) {
      // Neither sends more input: a stop, and Frames that show nothing.
      if (
        error instanceof OperationCancelledError ||
        error instanceof FrozenFrames
      ) {
        throw error;
      }
      log("error", `${errorMessage(error)}. Bring the character back`);
      await goHome();
      throw error;
    }
    await goHome();
  } catch (error) {
    if (
      error instanceof OperationCancelledError ||
      error instanceof FrozenFrames
    ) {
      log(
        "warn",
        `stopped with the character on ${place}: its own map is ${mapName(home.map)}, and AUTO was ${autoBefore}${movesLeft > 0 ? `. ${movesLeft} moves of the plan are left: the next Run goes on from there` : ""}`
      );
    }
    throw error;
  }
};
