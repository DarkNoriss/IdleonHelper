// Minehead Auto (#572, #546): looks at the Save, and when something is due plays
// one Minehead Cycle: an unfinished game, the plan, the way to the World 7 town,
// buying, the daily tries, and back to the character's map. It then says when
// to look again. The jobs are those of the one-use modes; what is due and when
// it comes back is the rule the page shows (shared/minehead/due.ts).
//
// Buying that fails does not stop the playing. Without the planning worker it
// neither buys nor starts a game (ADR 0074).

import { errorMessage } from "@/shared/error-message";
import type { BuyPlan } from "@/shared/minehead/buy-plan";
import type {
  MineheadCycleEnd,
  MineheadCycleSummary,
  MineheadThen,
} from "@/shared/minehead/cycle-summary";
import {
  type DuePlan,
  type DueSave,
  decideDue,
  dueSaveOf,
  type MineheadSwitches,
  nextResetAt,
  nextRun,
  type RunEnd,
  triesLeftNow,
  type Verdicts,
} from "@/shared/minehead/due";
import { dueLine } from "@/shared/minehead/due-words";
import type { GameKit } from "@/shared/minehead/game";
import { planInputOf } from "@/shared/minehead/plan-input";
import type { PlayedGame } from "@/shared/minehead/played-game";
import {
  baseDamageWith,
  mineCurrencyPerHourWith,
} from "@/shared/minehead/rules";
import { OPPONENTS } from "@/shared/minehead/tables";
import { WorkerUnavailableError } from "@/shared/worker-unavailable";
import type { MineheadBuy } from "@/types/scripts";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { endsHere, goAway } from "../../_shared/away/go-away";
import type { BackFromBefore } from "../../_shared/away/way-home";
import { FrozenFrames } from "../../_shared/back-off";
import { lookForGame } from "../../_shared/unfinished-game";
import type { AutoResult, WorkEnd } from "../../define-script";
import type { MineheadAutoMemory } from "./auto-memory";
import { type BuyDeps, createBuying } from "./buy";
import { finishGame } from "./finish";
import { closeScreen, openScreen } from "./game-end";
import type { SavedForAuto } from "./minehead-account";
import type { MineheadPlanning } from "./planning-thread";
import {
  isLeft,
  journeyOf,
  type LastEnd,
  type PlayDeps,
  type PlayEnd,
  playInTown,
  readForBuys,
  type Shown,
} from "./play";

export type MineheadAutoDeps = Omit<PlayDeps, "planning" | "keep"> &
  Pick<BuyDeps, "untouched"> & {
    planning: () => Omit<MineheadPlanning, "dispose">;
    /** With what was bought since; or why the Save is not enough. */
    savedForAuto: (snapshot: SaveSnapshot) => SavedForAuto | string;
    auto: MineheadAutoMemory;
    /** The Queue item's id. */
    sessionId: string;
    switches: MineheadSwitches;
    /** The next Run brings the character home. */
    keepWayHome: () => void;
    /** Why the character is not this Script's to move: another one has it off
     *  its map. null when it is. */
    awayFor: () => string | null;
    /** Whether a stop comes from a frozen game, not from the player. */
    isGameFrozen: () => boolean;
    /** Keeps a Minehead Cycle, also one that was stopped. */
    keepCycle: (summary: MineheadCycleSummary) => void;
  };

/** Plans anew after a buy that did not show what was predicted, so often. */
const BUY_ROUNDS = 3;
/** The Mine Currency per hour on the screen is rounded, and its plan allows
 *  for this much more. */
const MOST_RATE_DRIFT = 0.02;

const isRateOff = (predicted: number | null, shown: number | null): boolean =>
  predicted !== null &&
  shown !== null &&
  Math.abs(shown / predicted - 1) > MOST_RATE_DRIFT;

const NOTHING_KNOWN: DueSave = {
  open: null,
  allBeaten: null,
  triesLeft: null,
  clock: null,
  reset: null,
  receivedAt: null,
  staysPut: "unknown",
};

type Planned = {
  answer: BuyPlan;
  opponent: number;
  depthCharges: number | null;
  currencyPerHour: number | null;
};

/** What went wrong, or could not be told. */
const failedWork = (why: string, mayTryAgain = true): WorkEnd => ({
  kind: "failed",
  why,
  mayTryAgain,
});

/** The Run cannot go on without the answer. */
const isNoPlanning = (error: unknown): boolean =>
  error instanceof OperationCancelledError ||
  error instanceof WorkerUnavailableError;

const count = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

const isSameBuy = (a: MineheadBuy, b: MineheadBuy): boolean =>
  a.upgrade === b.upgrade && a.level === b.level && a.cost === b.cost;

const isTripDue = ({ play, buy }: Verdicts): boolean =>
  play.due === true || buy.due === true;

export const runMineheadAuto = async (
  deps: MineheadAutoDeps
): Promise<AutoResult> => {
  const { log, now, memory, auto, switches, save } = deps;
  const start = now();
  auto.begin(deps.sessionId);

  // ── What is known ────────────────────────────────────────────────────────

  const savedNow = (): SavedForAuto | string => {
    const latest = save.latest();
    return latest === null
      ? "there is no Save yet, sign in to sync one"
      : deps.savedForAuto(latest);
  };
  const dueSave = (): DueSave => {
    const latest = save.latest();
    const saved = savedNow();
    return latest === null || typeof saved === "string"
      ? NOTHING_KNOWN
      : dueSaveOf(
          saved.minehead,
          saved.whereabouts,
          auto.builtAt(latest) || null
        );
  };
  const decide = (plan: DuePlan): Verdicts =>
    decideDue({
      save: dueSave(),
      remembered: memory.state(),
      plan,
      now: now(),
      switches,
    });
  const comeBack = (
    end: RunEnd,
    work: WorkEnd,
    said: string,
    failure: string | null = null
  ): AutoResult => {
    const next = nextRun({
      save: dueSave(),
      remembered: memory.state(),
      switches,
      now: now(),
      end,
    });
    auto.ends(next, said, failure);
    return { nextRunAt: next.at, work };
  };

  if (!switches.play && !switches.buy) {
    const said = "Nothing is due now: playing and buying are both switched off";
    log("info", said);
    return comeBack({ kind: "done" }, { kind: "nothingDue", why: said }, said);
  }
  const first = save.latest();
  const saved = savedNow();
  if (first === null || typeof saved === "string") {
    const why = String(saved);
    log("info", `nothing done: ${why}`);
    return comeBack(
      { kind: "noSave" },
      failedWork(why),
      `Nothing was done: ${why}`
    );
  }
  if (auto.builtAt(first) === 0) {
    const said =
      "The Save is from before the app started: it waits for one of now";
    log("info", said);
    return comeBack({ kind: "oldSave" }, failedWork(said), said);
  }

  // ── The Minehead Cycle's record ──────────────────────────────────────────

  const games: PlayedGame[] = [];
  const bought: MineheadBuy[] = [];
  const failures: string[] = [];
  /** null while nothing was due. */
  let before = null as MineheadThen | null;
  /** Ahead of a game that may stand, and counts once one was played. */
  let beforeFinish = null as MineheadThen | null;
  /** As it was seen last in the game. */
  let opponent = null as number | null;
  const chargesOf = new Map<number, number>();
  const strengths = new Map<string, number>();

  const strengthOf = async (kit: GameKit): Promise<number | null> => {
    const key = JSON.stringify(kit);
    const known = strengths.get(key);
    // A stop leaves no time to ask
    if (known !== undefined || deps.token.isCancelled()) {
      return known ?? null;
    }
    try {
      const strength = await deps.planning().strength(kit);
      strengths.set(key, strength);
      return strength;
    } catch (error) {
      if (isNoPlanning(error)) {
        throw error;
      }
      log("warn", `Strength could not be worked out: ${errorMessage(error)}`);
      return null;
    }
  };

  /** Mine Currency per hour as the game showed it, with these levels. */
  const rateNow = (
    { character, minehead }: SavedForAuto,
    measured = memory.measured()
  ): number | null => {
    return measured?.character !== character ||
      measured.currencyPerHour === null
      ? null
      : mineCurrencyPerHourWith(
          measured.currencyPerHour,
          measured.account,
          minehead
        );
  };

  /** Throws without the planning worker, but at the end of the Run: then only
   *  the Strength is not known. */
  const stateNow = async ({
    isEnd = false,
    next = opponent,
  }: { isEnd?: boolean; next?: number | null } = {}): Promise<MineheadThen> => {
    const known = savedNow();
    const triesSeen = memory.triesSeen();
    if (typeof known === "string") {
      return {
        opponent: next,
        triesLeft: triesLeftNow(null, triesSeen),
        mineCurrency: null,
        currencyPerHour: null,
        baseDamage: null,
        strength: null,
        levels: [],
        researchLevel: null,
      };
    }
    const { minehead, character } = known;
    const measured = memory.measured();
    const baseDamage =
      measured?.character === character
        ? baseDamageWith(measured.baseDamage, measured.account, minehead)
        : null;
    const beaten = next ?? minehead.opponentsBeaten;
    const account = deps.account();
    let strength: number | null = null;
    if (beaten !== null && typeof account !== "string") {
      const against = Math.min(beaten, OPPONENTS.length - 1);
      const { kit } = account.setup(against);
      const depthCharges = chargesOf.get(against) ?? kit.depthCharges;
      const asked = strengthOf({ ...kit, depthCharges });
      strength = await (isEnd ? asked.catch(() => null) : asked);
    }
    return {
      opponent: beaten,
      triesLeft: triesLeftNow(minehead.triesLeft, triesSeen),
      mineCurrency: minehead.mineCurrency,
      currencyPerHour: rateNow(known),
      baseDamage,
      strength:
        strength === null || baseDamage === null ? null : strength * baseDamage,
      levels: minehead.upgradeLevels,
      researchLevel: known.researchLevel,
    };
  };

  const keep = (played: PlayedGame): void => {
    before ??= beforeFinish;
    games.push(played);
    opponent = played.opponent + (played.result === "won" ? 1 : 0);
  };

  // ── The plan ─────────────────────────────────────────────────────────────

  let plan = null as Planned | null;

  /** null when there can be none; throws without the planning worker. */
  const makePlan = async (shown: Shown | null): Promise<Planned | null> => {
    const known = savedNow();
    if (typeof known === "string") {
      return null;
    }
    const { minehead, researchLevel } = known;
    const next = shown?.opponent ?? opponent ?? minehead.opponentsBeaten;
    const against = next === null || next >= OPPONENTS.length ? null : next;
    const made = planInputOf(
      minehead,
      against,
      researchLevel,
      shown?.depthCharges ?? null
    );
    if (made.kind === "missing" || against === null) {
      log(
        "warn",
        `what to buy cannot be planned: the Save does not say ${made.kind === "missing" ? made.what.join("; nor ") : "which Opponent is next"}`
      );
      return null;
    }
    auto.does("plan");
    const currencyPerHour = rateNow(known);
    const serverCost = memory.measured()?.serverCost ?? null;
    try {
      const answer = await deps.planning().buys({
        ...made.input,
        currencyPerHour,
        ...(serverCost !== null && { costServerValue: serverCost }),
      });
      return (
        answer && {
          answer,
          opponent: against,
          depthCharges: made.input.outside.depthCharges,
          currencyPerHour,
        }
      );
    } catch (error) {
      if (isNoPlanning(error)) {
        throw error;
      }
      log("warn", `what to buy cannot be planned: ${errorMessage(error)}`);
      return null;
    }
  };

  /** Whether the screen shows something else than the plan was made for. */
  const contradicts = (made: Planned | null, shown: Shown): boolean => {
    if (made === null) {
      return true;
    }
    const known = savedNow();
    const rate = typeof known === "string" ? null : rateNow(known);
    return (
      made.opponent !== shown.opponent ||
      made.depthCharges !== shown.depthCharges ||
      (rate !== null &&
        (made.currencyPerHour === null ||
          isRateOff(made.currencyPerHour, rate)))
    );
  };

  // ── Buying ───────────────────────────────────────────────────────────────

  /**
   * Buys what the plan names on the open screen, and plans again when the
   * screen shows something else. A failure is noted, and the playing goes on.
   * @returns whether anything may have been bought.
   */
  const buyByPlan = async (): Promise<boolean> => {
    let list: readonly MineheadBuy[] = plan?.answer.buys ?? [];
    let failure: string | null = null;
    let hasTried = false;
    for (let round = 0; round < BUY_ROUNDS && list.length > 0; round++) {
      const known = savedNow();
      if (typeof known === "string") {
        break;
      }
      auto.does("buy");
      hasTried = true;
      const measured = memory.measured();
      const buying = createBuying(deps, {
        character: known.character,
        saved: () => known.minehead,
      });
      try {
        await buying.buy(
          list.map(({ upgrade, level, cost }) => ({ upgrade, level, cost }))
        );
        failure = null;
        const after = savedNow();
        if (
          typeof after === "string" ||
          !isRateOff(rateNow(after, measured), rateNow(after))
        ) {
          break;
        }
        log("info", "Mine Currency per hour is not as predicted: plan again");
        list = (await makePlan(shownLast))?.answer.buys ?? [];
        continue;
      } catch (error) {
        if (endsHere(error)) {
          throw error;
        }
        failure = errorMessage(error);
        log("error", `buying failed: ${failure}`);
      } finally {
        bought.push(...buying.bought());
      }
      if (buying.isUnsettled()) {
        break;
      }
      const isDone = (one: MineheadBuy): boolean =>
        buying.bought().some((done) => isSameBuy(done, one));
      const stopped = list.find((one) => !isDone(one));
      const again: Planned | null = await makePlan(shownLast);
      if (again === null) {
        break;
      }
      const [next] = again.answer.buys;
      if (next === undefined) {
        // By what the screen showed there is nothing to buy
        failure = null;
        break;
      }
      if (stopped !== undefined && isSameBuy(next, stopped)) {
        break;
      }
      log("info", "the screen showed something else, so it is planned again");
      list = again.answer.buys;
    }
    if (failure !== null) {
      failures.push(`buying: ${failure}`);
    }
    if (hasTried) {
      // Its buys are made; another plan comes with the next Opponent
      plan = plan && { ...plan, answer: { ...plan.answer, buys: [] } };
    }
    return hasTried;
  };

  let shownLast = null as Shown | null;
  const sees = async (shown: Shown): Promise<void> => {
    const isFirst = shownLast === null;
    shownLast = shown;
    ({ opponent } = shown);
    chargesOf.set(shown.opponent, shown.depthCharges);
    if (isFirst) {
      // The screen is newer than the Save, and has the base damage. After a
      // game that stood, only the numbers it left as they were are taken
      const then = games.length === 0 ? null : before;
      const seen = await stateNow({ next: then?.opponent ?? opponent });
      before =
        then === null
          ? seen
          : {
              ...then,
              currencyPerHour: seen.currencyPerHour,
              baseDamage: seen.baseDamage,
              strength: seen.strength,
            };
    }
  };
  const mayBuy = (): boolean =>
    switches.buy && memory.buyingStoppedAt() === null;

  /** Before each START: buys, at first and after a win. */
  const beforeGame = async (shown: Shown, last: LastEnd): Promise<boolean> => {
    await sees(shown);
    let isBought = false;
    if (mayBuy()) {
      const isNew =
        last === "won" ||
        (last === "first"
          ? contradicts(plan, shown)
          : plan?.opponent !== shown.opponent);
      if (isNew) {
        log("info", "plan what to buy by what the screen shows");
        plan = await makePlan(shown);
      }
      isBought = await buyByPlan();
    }
    auto.plays(games.length + 1);
    return isBought;
  };

  /** A trip only to buy, with playing switched off. */
  const buyInTown = async (): Promise<void> => {
    const why = await openScreen(deps, true);
    if (why !== null) {
      throw new Error(why);
    }
    const shown = await readForBuys(townDeps);
    if (shown !== null) {
      await sees(shown);
      if (contradicts(plan, shown)) {
        plan = await makePlan(shown);
      }
    }
    if (mayBuy()) {
      await buyByPlan();
    }
    if (failures.length === 0 || bought.length > 0) {
      const { reset } = dueSave();
      memory.boughtOnly({ at: now(), reset });
    }
    await closeScreen(deps);
  };

  const townDeps = { ...deps, keep, beforeGame };

  // ── The Minehead Cycle ───────────────────────────────────────────────────

  let playEnd = null as PlayEnd | null;
  /** What went wrong in the games. */
  let cause = null as string | null;
  let stop: unknown = null;
  let ended = "done" as MineheadCycleEnd;
  /** Whether it came to its end with tries left. */
  let hasMore = false;
  /** Set when the Run ends with nothing done. */
  let idle = null as { said: string; end: RunEnd } | null;

  const finish = (): Promise<void> =>
    finishGame({
      ...deps,
      keep,
      planning: () => deps.planning().forGame(),
    });

  /** After a Game restart or a Run that was cut off; null when no Save of the
   *  restarted game came. What fails is tried again by the next Run. */
  const beforeTrip = async (): Promise<BackFromBefore | null> => {
    try {
      const back = await deps.beforeMode();
      if (back === null) {
        deps.keepWayHome();
      } else if (back.broughtTo !== undefined) {
        deps.left.set(null);
      }
      return back;
    } catch (error) {
      if (!(error instanceof OperationCancelledError)) {
        deps.keepWayHome();
      }
      throw error;
    }
  };

  const decideNow = (): Verdicts => decide(plan?.answer ?? "failed");
  /** How a Run ended that played no try and in which nothing went wrong. What
   *  the Save does not tell of was not done, whatever else was. */
  const workWithout = (otherwise: WorkEnd): WorkEnd => {
    const verdicts = decideNow();
    const { play, buy } = verdicts;
    if (play.why.kind === "unread") {
      return failedWork(dueLine(verdicts), false);
    }
    return play.due === null || buy.due === null || play.why.kind === "oldTries"
      ? failedWork(dueLine(verdicts))
      : otherwise;
  };

  const cycle = async (): Promise<void> => {
    // A read, no input: what stands is seen before anything is decided
    const stands = await lookForGame(deps);
    if (stands !== null) {
      memory.saw(stands, now());
    }
    let verdicts = decide("pending");
    if (verdicts.finish.due) {
      before = await stateNow();
      auto.does("finish");
      await finish();
      auto.does("look");
    } else if (stands === true) {
      idle = { said: dueLine(verdicts), end: { kind: "done" } };
      return;
    } else if (stands === null && verdicts.play.due) {
      // A Lava message can hide it: that is closed, now that something is due
      beforeFinish = await stateNow();
      await finish();
    }

    const back = await beforeTrip();
    if (back === null) {
      idle = {
        said: "Nothing was done: no Save came since the game is back",
        end: { kind: "noSave" },
      };
      return;
    }

    verdicts = decide("pending");
    if (verdicts.buy.why.kind === "planning") {
      plan = await makePlan(null);
      verdicts = decide(plan?.answer ?? "failed");
    }
    const journey = journeyOf(deps, back, () => {
      const newest = decideNow();
      return isTripDue(newest) ? null : dueLine(newest);
    });
    if (typeof journey === "string") {
      throw new Error(journey);
    }
    const isStranded = isLeft(deps, journey.character);
    if (!isTripDue(verdicts) && !isStranded) {
      if (before === null) {
        idle = { said: dueLine(verdicts), end: { kind: "done" } };
      }
      return;
    }
    const away = deps.awayFor();
    if (away !== null) {
      throw new Error(away);
    }
    if (isTripDue(verdicts)) {
      const account = deps.account();
      if (typeof account === "string") {
        throw new Error(account);
      }
      // Asks the planning worker too: without it there is no trip
      before ??= await stateNow();
    }
    let isOver = false;
    const stays = await goAway(
      { ...deps, ...back },
      {
        ...journey,
        changed:
          journey.changed &&
          ((map) => {
            const why = journey.changed!(map);
            isOver = why !== null;
            return why;
          }),
      },
      async (trip) => {
        verdicts = decideNow();
        if (isTripDue(verdicts)) {
          await trip.goToTown();
          if (verdicts.play.due) {
            auto.does("play");
            try {
              playEnd = await playInTown(townDeps, start);
            } catch (error) {
              // The way home fails on a game that stands, and hides this one
              cause = errorMessage(error);
              throw error;
            }
          } else {
            await buyInTown();
          }
        }
        auto.does("home");
      }
    );
    if (stays === null) {
      return;
    }
    if (!isOver) {
      throw new Error(stays);
    }
    log("info", "the newer Save leaves nothing to do");
    if (games.length === 0) {
      before = null;
      idle = { said: stays, end: { kind: "done" } };
    }
  };

  try {
    await cycle();
    hasMore = playEnd === "timeUp";
    if (failures.length > 0) {
      ended = "failed";
    } else if (playEnd === "timeUp") {
      ended = "timeUp";
    }
  } catch (error) {
    if (error instanceof OperationCancelledError) {
      stop = error;
      ended = "stopped";
      if (deps.isGameFrozen()) {
        ended = "frozen";
        failures.push("the game froze");
      }
    } else {
      ended =
        error instanceof FrozenFrames
          ? "frozen"
          : memory.state().unfinished !== null
            ? "stands"
            : "failed";
      const message = errorMessage(error);
      failures.push(
        ...(cause === null || cause === message ? [] : [cause]),
        message
      );
      log("error", `the Minehead Cycle failed: ${errorMessage(error)}`);
    }
  }

  // ── What it leaves ───────────────────────────────────────────────────────

  const why = failures.length === 0 ? null : failures.join("; ");
  if (before !== null) {
    deps.keepCycle({
      start,
      end: now(),
      before,
      after: await stateNow({ isEnd: true }),
      bought,
      games,
      ended,
      reset: nextResetAt(dueSave(), now()),
      why,
    });
  }
  if (stop !== null) {
    auto.ends(null, "Stopped", null);
    throw stop;
  }
  if (ended === "failed" || ended === "stands" || ended === "frozen") {
    const waitMinutes = auto.waitAfter(
      ended === "frozen" ? "frozen" : "failed"
    );
    log("info", `it went wrong, so it runs again in ${waitMinutes} minutes`);
    return comeBack(
      { kind: ended, waitMinutes },
      hasMore
        ? { kind: "moreToday", why: `tries are left, and ${why}` }
        : // A number that did not read in too many Runs ends the day.
          failedWork(why ?? ended, decideNow().play.why.kind !== "unread"),
      `The last Run went wrong: ${why}`,
      why
    );
  }
  auto.wentWell();
  if (idle !== null) {
    const { said, end } = idle;
    log("info", said);
    return comeBack(
      end,
      end.kind === "noSave"
        ? failedWork(said)
        : workWithout({ kind: "nothingDue", why: said }),
      said
    );
  }
  if (before === null) {
    const said =
      "Nothing is due now, and the character is back on its map: an earlier Run had left it";
    log("info", said);
    return comeBack(
      { kind: "done" },
      workWithout({ kind: "nothingDue", why: dueLine(decideNow()) }),
      said
    );
  }
  const won = games.filter(({ result }) => result === "won").length;
  const said = `The Minehead Cycle is over: ${count(bought.length, "level")} bought, ${count(games.length, "game")} played, ${won} won`;
  log("info", said);
  return hasMore
    ? comeBack(
        { kind: "timeUp" },
        { kind: "moreToday", why: "the time was up with tries left" },
        said
      )
    : comeBack(
        { kind: "done" },
        playEnd === null ? workWithout({ kind: "done" }) : { kind: "done" },
        said
      );
};
