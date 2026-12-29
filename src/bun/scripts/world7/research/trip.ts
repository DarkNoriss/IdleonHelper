// The `observations` mode: one Observation trip (#408, ADR 0055). It takes the
// active character to the map of a missing Observation, uses the day's
// Observation rolls there and goes on to the next after a find. The character
// stays where the last one was (ADR 0111).
//
// A roll cannot be taken back, so one is sent only while the panel of the
// Observation expected is in view with a roll left, and never again before the
// last one is accounted for. A trip goes by its Save and the panel; of an
// earlier Run it knows that a newer Save has to show its rolls (#790), and which
// Observations it could not do: those come last.

import { OBSERVATIONS } from "../../../../shared/research/tables";
import {
  characterOf,
  type MissingOne,
  missingOnes,
  NO_TRIP_TEXT,
  type NoTrip,
  NOT_ON_TRIP_TEXT,
  noTripReason,
  type Way,
  wayTo,
} from "../../../../shared/research/trip";
import { townOf } from "../../../../shared/research/world-map";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { Point } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import { mapName, NEWER_SAVE_MS } from "../../_shared/away/away";
import { nextReset, type OpenRoll } from "./memory";
import { OBSERVATION_PANEL, type ObservationPanel, readPanel } from "./panel";
import { type Memories, type ResearchNow, researchNow } from "./research-now";
import { type Away, goAway, RESEARCH_WORLD, type VisitDeps } from "./visit";

export type TripWorkDeps = VisitDeps & { memories: Memories };

export type TripDeps = TripWorkDeps & { save: RunSave };

/** On the HP bars, where a click does nothing. The game takes only the first
 *  mouse move after a click (#394). */
const HARMLESS: Point = { x: 280, y: 540 };
const CLICK_SETTLE_MS = 300;
/** How long the panel may stay in view once the mouse is moved off it. */
const PANEL_GOES_MS = 1000;
const POLL_MS = 150;
/** Reading the panel takes about 0.65 s by itself (seen, #408). */
const PANEL_SHOWS_MS = 2500;

/** Where to try for the sparkles: they answer about 44 pixels to each side. */
const AROUND: readonly Point[] = [
  { x: 0, y: 0 },
  { x: 0, y: -40 },
  { x: 0, y: 40 },
  { x: -40, y: 0 },
  { x: 40, y: 0 },
];
/** Clicks that are no roll, for one look for the sparkles: one before each of
 *  those points, and one more before the scroll. */
const LOOK_CLICKS = AROUND.length + 1;

/** The count drops about 0.7 s after a roll (seen, #394). */
const ROLL_COUNTS_MS = 4000;
/** A find leaves the count like a miss does. It shows "OBSERVATION FOUND!" and
 *  the panel goes about 4.3 s after the click (seen, #408). */
const FIND_SHOWS_MS = 6000;
/** Reads in a row without the panel before it counts as gone. */
const GONE_READS = 3;

/** After a miss the sparkles take no roll for 0.75 s (game code, #394). */
const AFTER_MISS_MS = 1000;
const LOST_CLICKS = 3;
/** Observations in a row where the game does not do what it is sent: each costs
 *  teleports, and the next would too. One given up for another reason ends the
 *  row: the game did answer. */
const MOST_DEAD_ENDS = 2;

/** The walk to sparkles that are never in view on arrival. */
const WALK_MS = 6000;

const nameOf = (observation: number): string =>
  OBSERVATIONS[observation]?.name ?? `Observation ${observation + 1}`;

/** How the rolls at one Observation ended. */
type RollsEnd =
  | "found"
  | "no-rolls"
  | "unanswered"
  | "stuck"
  /** The same, and not one of this arrival counted. */
  | "never-counted"
  /** As many clicks as one arrival, or the whole trip, may send. */
  | "too-many-here"
  | "too-many"
  | "not-seen"
  /** Rolls were taken and all are answered, but the sparkles are no longer
   *  where they were on arrival. */
  | "moved-away";

/** An Observation trip from what is known now. */
export const createTrip = (deps: TripWorkDeps, research: ResearchNow) => {
  const { game, log, wait, now } = deps;
  const memory = deps.memories.trips;
  const saved = () => research.saved().research;
  const whereabouts = () => research.saved().whereabouts;

  /** The next reset from now: one may pass during the trip. */
  const resetAt = () =>
    nextReset(research.savedAt(), saved().secondsToReset, now());
  const rollsLeft = () =>
    memory.rollsLeft(
      { left: saved().rollsLeft, receivedAt: research.builtAt() },
      now()
    );
  /** Not tried again in this trip, whatever the memory keeps. */
  const givenUp = new Set<number>();
  /** Left alone for the rest of this trip only: rolls count there, so the next
   *  Run may go on (ADR 0113). */
  const leftForNow = new Set<number>();
  /** Those where a roll of this trip counted. */
  const rolledFor = new Set<number>();
  /** A roll of this Run left the count, or found one: only then has the Run
   *  done what its alert asks for (ADR 0113). What became of an earlier Run's
   *  last roll is that Run's work (#803). */
  let hasDone = false;
  /** The hard cap on roll clicks (ADR 0113): whatever the panel and the Saves
   *  say, a trip sends no more than its rolls at the start and
   *  `LOST_CLICKS` for each Observation tried. */
  let clicks = 0;
  let rollsAtStart: number | null = null;
  const tried = new Set<number>();
  const mostClicks = (): number =>
    (rollsAtStart ?? 0) + LOST_CLICKS * tried.size;
  /** The clicks beside the sparkles have a cap of their own: one look for the
   *  sparkles for each roll click that the trip may send. */
  let harmlessClicks = 0;
  const withGivenUp = (why: string): string =>
    givenUp.size === 0
      ? `the trip is over: ${why}`
      : `the trip is over: ${why}; given up until the daily reset: ${[...givenUp].map(nameOf).join(", ")}`;
  /** The Run could not do its work, so it ends as failed (ADR 0113). */
  const failedBy = (why: string): Error => new Error(withGivenUp(why));
  const missingFrom = (map: number | null): MissingOne[] =>
    missingOnes(
      saved(),
      { ...whereabouts(), currentMap: map },
      memory.trip(now())
    ).filter(
      ({ observation }) =>
        !givenUp.has(observation) && !leftForNow.has(observation)
    );
  /** Why there is nothing to do now; null when there is. */
  const nothingToDo = (missing: readonly MissingOne[]): NoTrip | null =>
    noTripReason(characterOf(saved(), whereabouts()), missing, rollsLeft());

  /** What the newest Save says of a roll; null when it cannot know yet. */
  const answerTo = ({
    observation,
    before,
    sentAt,
  }: OpenRoll): "found" | "missed" | null => {
    if (research.builtAt() <= sentAt) {
      return null;
    }
    if (saved().observations[observation]?.found) {
      return "found";
    }
    const { rollsLeft: left } = saved();
    // Written long after it with as many rolls: the game never took the roll.
    return (left !== null && left < before) ||
      research.builtAt() >= sentAt + CLOUD_WRITE_INTERVAL_MS
      ? "missed"
      : null;
  };

  /** Waits for the Save that says what became of the last roll; null when
   *  none came, and the roll stays open. */
  const settleRoll = async (
    roll: OpenRoll
  ): Promise<"found" | "missed" | null> => {
    const deadline = now() + NEWER_SAVE_MS;
    let answer = answerTo(roll);
    while (answer === null && now() < deadline) {
      if (!(await research.newer(roll.sentAt, deadline - now()))) {
        return null;
      }
      answer = answerTo(roll);
    }
    if (answer === null) {
      return null;
    }
    memory.sawRolls(saved().rollsLeft ?? roll.before - 1, now(), resetAt());
    if (answer === "found") {
      memory.foundOne(roll.observation, now());
    }
    memory.rollAnswered();
    return answer;
  };

  /** Settles the last roll of an earlier Run, or waits for the Save that shows
   *  what it did, and says why there is no trip to make; null when there is
   *  one. Throws when no Save came to tell. */
  const prepare = async (): Promise<string | null> => {
    let plan = missingFrom(whereabouts().currentMap);
    const open = memory.openRoll();
    if (open !== null && nothingToDo(plan) === null) {
      log(
        "info",
        "what became of the last roll is not known: wait for a Save to say"
      );
      if ((await settleRoll(open)) === null) {
        throw new Error(
          "no trip: no Save says yet what became of the last roll"
        );
      }
      plan = missingFrom(whereabouts().currentMap);
    }
    if (
      open === null &&
      nothingToDo(plan) === null &&
      !memory.isSure(research.builtAt())
    ) {
      log(
        "info",
        "the last Save is older than what an earlier Run did: wait for a newer one, at most 5 minutes"
      );
      if (!(await research.newer(memory.shownFrom(), NEWER_SAVE_MS))) {
        throw new Error(
          "no trip: no newer Save came in 5 minutes to show what an earlier Run did"
        );
      }
      plan = missingFrom(whereabouts().currentMap);
    }
    for (const { observation, map, notOnTrip } of plan) {
      if (notOnTrip !== null) {
        log(
          "info",
          `leave out ${nameOf(observation)} on ${mapName(map)}: ${NOT_ON_TRIP_TEXT[notOnTrip]}`
        );
      }
    }
    const reason = nothingToDo(plan);
    if (reason === "no-rolls") {
      // The alert would go on by a count that an earlier Run saw.
      memory.sawRolls(0, now(), resetAt());
    }
    return reason === null ? null : NO_TRIP_TEXT[reason];
  };

  // ── Rolling ──────────────────────────────────────────────────────────────

  /**
   * Takes the mouse off the sparkles, so that a press that is no roll cannot be
   * one: a press is sent with no move before it, and the game may go by where
   * the mouse was (#803). Two moves, since on the Research screen the game went
   * by the move before the last one (seen live, #411).
   */
  const leaveSparkles = async (): Promise<void> => {
    await game.hover({ x: HARMLESS.x - 1, y: HARMLESS.y - 1 });
    await game.hover(HARMLESS);
  };
  /** Whether no panel is in view, after the mouse left the sparkles: while one
   *  is, the game has the mouse on them, and any click could be a roll that
   *  nothing counts. */
  const isOffSparkles = async (): Promise<boolean> => {
    const until = now() + PANEL_GOES_MS;
    // A row that has begun is looked at to its end, however slow a look is.
    for (let gone = 0; gone > 0 || now() < until;) {
      await wait(POLL_MS);
      gone = (await game.look(OBSERVATION_PANEL)).length === 0 ? gone + 1 : 0;
      if (gone >= GONE_READS) {
        return true;
      }
    }
    return false;
  };
  /** Moves the mouse off the sparkles with no press: by a scroll of nothing
   *  when the game does not take the moves (#394). False when it stays. */
  const moveOff = async (): Promise<boolean> => {
    await leaveSparkles();
    if (await isOffSparkles()) {
      return true;
    }
    await game.scroll(HARMLESS, 0);
    return isOffSparkles();
  };
  /** The click after which the game takes a mouse move; none while a panel is
   *  in view. */
  const clickHarmless = async (): Promise<void> => {
    if (!(await moveOff())) {
      log(
        "info",
        "the panel stays with the mouse moved off: no click before the next move"
      );
      return;
    }
    if (harmlessClicks >= LOOK_CLICKS * mostClicks()) {
      throw failedBy(
        `clicked ${harmlessClicks} times beside the sparkles, as often as its rolls allow`
      );
    }
    harmlessClicks++;
    await game.click(HARMLESS);
    await wait(CLICK_SETTLE_MS);
  };

  /** Puts the mouse on the sparkles until their panel shows. */
  const showPanel = async (
    observation: number,
    middle: Point
  ): Promise<{ panel: ObservationPanel; at: Point } | null> => {
    const tryAt = async (at: Point, how: "hover" | "scroll") => {
      await clickHarmless();
      await (how === "hover" ? game.hover(at) : game.scroll(at, 0));
      const until = now() + PANEL_SHOWS_MS;
      while (now() < until) {
        await wait(POLL_MS);
        const panel = await readPanel(game);
        if (panel?.observation === observation) {
          return { panel, at };
        }
        if (panel !== null) {
          log(
            "warn",
            `the panel is of ${nameOf(panel.observation)}, not of ${nameOf(observation)}: no roll`
          );
          return null;
        }
      }
      return null;
    };
    for (const [i, { x, y }] of AROUND.entries()) {
      const at = { x: middle.x + x, y: middle.y + y };
      const seen = await tryAt(at, "hover");
      if (seen) {
        return seen;
      }
      // The way that worked in #394, should the game not take the hover.
      const scrolled = i === 0 ? await tryAt(at, "scroll") : null;
      if (scrolled) {
        log("warn", "the panel came by a scroll of nothing, not by the hover");
        return scrolled;
      }
    }
    return null;
  };

  /** Whether the panel goes within a time. */
  const panelGoes = async (forMs: number): Promise<boolean> => {
    const until = now() + forMs;
    for (let gone = 0; now() < until;) {
      await wait(POLL_MS);
      gone = (await readPanel(game)) === null ? gone + 1 : 0;
      if (gone >= GONE_READS) {
        return true;
      }
    }
    return false;
  };

  const rollFor = async ({
    observation,
    at: middle,
  }: { observation: number } & Pick<Way, "at">): Promise<RollsEnd> => {
    tried.add(observation);
    let shown = await showPanel(observation, middle);
    let lost = 0;
    let rolled = 0;
    /** The last roll that left the count: a miss, or a find that shows late. */
    let counted: OpenRoll | null = null;
    /** A click since then that was not counted in time: it still can be. */
    let late: OpenRoll | null = null;
    /** A roll that only a Save says was taken: the panel has to show it too. */
    let savedOnly = null as OpenRoll | null;
    let clicksHere = 0;
    let rollsAtFirst: number | null = null;
    /** A roll left the count: `left` are left. */
    const countRoll = (roll: OpenRoll, left: number): void => {
      lost = 0;
      rolled++;
      rolledFor.add(observation);
      hasDone = true;
      counted = roll;
      late = null;
      memory.sawRolls(left, now(), resetAt());
      log(
        "info",
        `roll ${rolled} for ${nameOf(observation)} sent, ${left} left`
      );
    };
    /** The panel once its count is another than `before`, or as it is when the
     *  time is over; null when it went away. */
    const countAfter = async (
      before: number
    ): Promise<ObservationPanel | null> => {
      const until = now() + ROLL_COUNTS_MS;
      let gone = 0;
      let after: ObservationPanel | null = null;
      while (now() < until) {
        await wait(POLL_MS);
        after = await readPanel(game);
        gone = after === null ? gone + 1 : 0;
        if (
          gone >= GONE_READS ||
          (after !== null && after.rollsLeft !== before)
        ) {
          break;
        }
      }
      return after;
    };
    const lostEnd = (): RollsEnd => (rolled === 0 ? "never-counted" : "stuck");
    /** A roll after which the panel went: null when there can be another. */
    const afterPanel = async (roll: OpenRoll): Promise<RollsEnd | null> => {
      log(
        "info",
        "the panel went away after the roll: wait for a Save to say what it was"
      );
      memory.rollSent(roll);
      const resetIn = saved().secondsToReset;
      const answer = await settleRoll(roll);
      if (answer !== "missed") {
        hasDone ||= answer === "found";
        return answer ?? "unanswered";
      }
      const { rollsLeft: left, secondsToReset } = saved();
      if (roll !== counted && (left === null || left >= roll.before)) {
        // By the game's own countdown: our clock runs ahead of the game's.
        const isReset =
          resetIn !== null &&
          secondsToReset !== null &&
          secondsToReset > resetIn;
        if (left === null || isReset) {
          log(
            "info",
            `whether the game took the roll is not known: ${left === null ? "the Save has no count of the rolls" : `a daily reset came since, ${left} left`}`
          );
        } else {
          log(
            "warn",
            `the Save says the game did not take the roll, ${left} left`
          );
        }
        // One that is `late` was counted as lost when it was sent.
        if (roll !== late) {
          lost++;
        }
        return lost >= LOST_CLICKS ? lostEnd() : null;
      }
      hasDone = true;
      if (roll !== counted) {
        rolled++;
        rolledFor.add(observation);
        savedOnly = roll;
      }
      log("info", `the Save says the roll missed, ${rollsLeft()} left`);
      return null;
    };
    while (shown !== null) {
      const { at } = shown;
      const before = shown.panel.rollsLeft;
      if (late !== null && before < late.before) {
        countRoll(late, before);
        await wait(AFTER_MISS_MS);
      }
      if (savedOnly !== null) {
        const isShown = before < savedOnly.before;
        savedOnly = null;
        lost = isShown ? 0 : lost + 1;
        if (lost >= LOST_CLICKS) {
          return lostEnd();
        }
      }
      memory.sawRolls(before, now(), resetAt());
      if (before < 1) {
        if (counted !== null && (await panelGoes(FIND_SHOWS_MS))) {
          memory.rollSent(counted);
          log(
            "info",
            `the panel went away after the last roll: it may have found ${nameOf(observation)}, the next Save says`
          );
        }
        return "no-rolls";
      }
      // One look right before the click: the panel is still this one.
      const still = await readPanel(game);
      const unsettled: OpenRoll | null = late ?? counted;
      if (
        still === null &&
        unsettled !== null &&
        (await panelGoes(FIND_SHOWS_MS))
      ) {
        const end = await afterPanel(unsettled);
        if (end !== null) {
          return end;
        }
        counted = late = null;
        shown = await showPanel(observation, middle);
        continue;
      }
      if (
        late !== null &&
        still?.observation === observation &&
        still.rollsLeft < before
      ) {
        shown = { panel: still, at };
        continue;
      }
      if (still?.observation !== observation || still.rollsLeft !== before) {
        if (++lost >= LOST_CLICKS) {
          // The last click can still be counted, or have found it.
          const last = late === null ? still : await countAfter(before);
          if (late !== null && last === null) {
            const end = await afterPanel(late);
            if (end !== null) {
              return end;
            }
            counted = late = null;
          } else if (
            late === null ||
            last?.observation !== observation ||
            last.rollsLeft >= before
          ) {
            return lostEnd();
          } else {
            shown = { panel: last, at };
            continue;
          }
        }
        shown = await showPanel(observation, middle);
        continue;
      }
      rollsAtFirst ??= before;
      rollsAtStart ??= before;
      const isTripOver = clicks >= mostClicks();
      if (isTripOver || clicksHere >= rollsAtFirst + LOST_CLICKS) {
        const hasCounted = isTripOver ? rolledFor.has(observation) : rolled > 0;
        if (hasCounted) {
          leftForNow.add(observation);
        }
        log(
          "warn",
          `clicked ${isTripOver ? clicks : clicksHere} times with ${before} rolls left: stop${hasCounted ? "; rolls are left for the next Run" : ""}`
        );
        return isTripOver ? "too-many" : "too-many-here";
      }
      clicks++;
      clicksHere++;
      const roll = { observation, before, sentAt: now() };
      memory.rollSent(roll);
      // The one place that sends a roll: only the cap above bounds every path.
      await game.click(at);

      let after = await countAfter(before);
      // A count that went up is a reset or a misread, not this roll.
      if (after !== null && after.rollsLeft >= before) {
        lost++;
        late = roll;
        log(
          "warn",
          after.rollsLeft > before
            ? `the roll was not counted: the rolls left went up from ${before} to ${after.rollsLeft}`
            : `the roll was not counted after ${ROLL_COUNTS_MS / 1000} s`
        );
        if (lost >= LOST_CLICKS) {
          // No click follows that would see a late count.
          after = await countAfter(before);
        }
      }
      if (after !== null) {
        memory.rollAnswered();
      }
      if (after !== null && after.rollsLeft >= before) {
        if (lost >= LOST_CLICKS) {
          return lostEnd();
        }
        shown = { panel: after, at };
        continue;
      }
      if (after !== null) {
        countRoll(roll, after.rollsLeft);
        shown = { panel: after, at };
        await wait(AFTER_MISS_MS);
        continue;
      }

      // The panel is gone: this roll or the one before found it, or something
      // else took it away.
      memory.sawRolls(before - 1, now(), resetAt());
      const end = await afterPanel(roll);
      if (end !== null) {
        return end;
      }
      counted = late = null;
      shown = await showPanel(observation, middle);
    }
    if (rolled === 0) {
      return "not-seen";
    }
    // A last roll no Save has answered may be a find: that is no place to
    // go back to.
    return counted === null ? "moved-away" : "stuck";
  };

  // ── The way ──────────────────────────────────────────────────────────────

  const goTo = async (
    { go, lookOn, isLost }: Away,
    { stop, map, walk }: Way
  ): Promise<"closed" | "no-stop" | "unread" | "stayed" | null> => {
    if (stop !== null) {
      log(
        "info",
        `go to ${mapName(stop)} first: from there the sparkles are in view`
      );
      const failed = await go(stop);
      if (failed !== null) {
        return failed === "closed" ? "no-stop" : failed;
      }
      const seen = await lookOn(stop);
      if (seen === "unread") {
        return "unread";
      }
      if (seen === "elsewhere") {
        isLost();
        return "stayed";
      }
    }
    log("info", `go to ${mapName(map)}`);
    const failed = await go(map);
    if (failed === null && walk !== null) {
      await game.click(walk);
      await wait(WALK_MS);
    }
    return failed;
  };

  const make = async (away: Away): Promise<void> => {
    const unreadOn = (map: number): Error =>
      failedBy(`the world map could not be read on the way to ${mapName(map)}`);
    /**
     * Before a click on the way to another map: false when the game still has
     * the mouse on the sparkles, and none may follow. When no move takes it
     * off the sparkles, one click does: the game takes a move only after a
     * click (#394). It may roll, so it counts as a roll click for the cap, and
     * for the Save that a next Run waits for.
     */
    const freeMouse = async (observation: number): Promise<boolean> => {
      if (await moveOff()) {
        return true;
      }
      if (clicks >= mostClicks()) {
        return false;
      }
      log(
        "warn",
        "the panel stays with the mouse moved off: one click beside the sparkles is to free it, counted as a roll"
      );
      const panel = await readPanel(game);
      clicks++;
      memory.rollSent({
        observation: panel?.observation ?? observation,
        before: panel?.rollsLeft ?? rollsLeft() ?? 0,
        sentAt: now(),
      });
      await game.click(HARMLESS);
      await wait(CLICK_SETTLE_MS);
      return moveOff();
    };
    const panelStays = (): Error =>
      failedBy(
        "the panel stays in view with the mouse moved off, so a click could be a roll: move the mouse in the game by hand"
      );
    /** Ends the trip: as failed when it did nothing and gave something up. */
    const end = (why: string): void => {
      if (!hasDone && givenUp.size > 0) {
        throw failedBy(why);
      }
      log("info", withGivenUp(why));
    };
    /** Left out until the reset, by the alert too: it would name them for a Run
     *  that does the same again. */
    const giveUp = (ones: readonly MissingOne[]): void => {
      for (const { observation, notOnTrip } of ones) {
        if (notOnTrip === null) {
          givenUp.add(observation);
          memory.didNotSee(observation, now(), resetAt());
        }
      }
    };
    const noTeleport = (map: number, missing: readonly MissingOne[]): Error => {
      // Without a TELEPORT there is no way to any of them.
      giveUp(missing);
      return failedBy(
        `TELEPORT did not take the character to ${mapName(map)}: no teleport left, or the game is not answering`
      );
    };
    /** From a map that a look did not confirm: where the sparkles are on
     *  arrival depends on it, so the trip goes on only from a town it sees. */
    const startFromTown = async (): Promise<void> => {
      const town = townOf(RESEARCH_WORLD);
      away.isLost();
      const failed = await away.go(town);
      const seen = failed === null ? await away.lookOn(town) : failed;
      if (seen === "unread") {
        throw unreadOn(town);
      }
      if (seen === "closed") {
        throw failedBy(`${mapName(town)} cannot be selected on the world map`);
      }
      if (seen !== "here") {
        away.isLost();
        throw noTeleport(town, missingFrom(town));
      }
    };
    /** What an earlier Run of today could not do comes last. */
    const markedBefore = memory.markedToday(now());
    let deadEnds = 0;
    /** Where the mouse was last on the sparkles, until it is known to be off. */
    let rolledAt: number | null = null;
    rollsAtStart = rollsLeft();

    const from = away.map();
    const [first] = missingFrom(from);
    // A trip that was stopped leaves the mouse on the sparkles.
    if (
      first !== undefined &&
      nothingToDo(missingFrom(from)) === null &&
      !(await isOffSparkles()) &&
      !(await freeMouse(first.observation))
    ) {
      throw panelStays();
    }
    if (
      nothingToDo(missingFrom(from)) === null &&
      (from === null || (await away.lookOn(from)) !== "here")
    ) {
      log(
        "info",
        from === null
          ? "the Save does not name the character's map: start from the town"
          : `the world map does not show the character on ${mapName(from)}, as the Save does: start from the town`
      );
      await startFromTown();
    }
    for (;;) {
      const here = away.map() ?? townOf(RESEARCH_WORLD);
      const missing = missingFrom(here);
      const reason = nothingToDo(missing);
      if (reason !== null) {
        const isAllGivenUp =
          givenUp.size + leftForNow.size > 0 && reason !== "no-rolls";
        return end(
          isAllGivenUp ? "nothing else can be tried" : NO_TRIP_TEXT[reason]
        );
      }
      if (deadEnds >= MOST_DEAD_ENDS) {
        return end(`${deadEnds} Observations in a row did not work`);
      }
      if (rolledAt !== null && !(await freeMouse(rolledAt))) {
        throw panelStays();
      }
      rolledAt = null;
      const open = missing.filter(({ notOnTrip }) => notOnTrip === null);
      const next =
        open.find(({ observation }) => !markedBefore.has(observation)) ??
        open[0]!;
      const way = wayTo(whereabouts(), next.observation, here)!;
      const name = nameOf(next.observation);
      log("info", `for ${name}, which a roll of ${next.roll} finds`);
      const failed = await goTo(away, way);
      if (failed === "unread") {
        // It says nothing of any map: the next Run may read it.
        throw unreadOn(way.map);
      }
      if (failed === "stayed") {
        throw noTeleport(way.map, missing);
      }
      if (failed === "closed" || failed === "no-stop") {
        giveUp([next]);
        // The game showed its world map, so this is no dead end.
        deadEnds = 0;
        log(
          "warn",
          `${mapName(failed === "no-stop" ? way.stop! : way.map)} cannot be selected on the world map: leave out ${name}`
        );
        continue;
      }
      const result = await rollFor({
        observation: next.observation,
        at: way.at,
      });
      // Also after the last one: the character stays here, and the next click,
      // of any Script, can come after the daily reset.
      await leaveSparkles();
      rolledAt = next.observation;
      if (result === "found") {
        deadEnds = 0;
        log("info", `found ${name}, ${rollsLeft()} rolls left`);
      } else if (result === "not-seen") {
        if (!(await freeMouse(next.observation))) {
          giveUp([next]);
          throw panelStays();
        }
        rolledAt = null;
        const seen = await away.lookOn(way.map);
        if (seen === "unread") {
          throw unreadOn(way.map);
        }
        giveUp([next]);
        if (seen === "elsewhere") {
          deadEnds++;
          away.isLost();
          log(
            "warn",
            `the character did not get to ${mapName(way.map)}: leave out ${name}`
          );
          if (
            deadEnds < MOST_DEAD_ENDS &&
            nothingToDo(missingFrom(townOf(RESEARCH_WORLD))) === null
          ) {
            await startFromTown();
          }
          continue;
        }
        // The game took the character there.
        deadEnds = 0;
        log(
          "warn",
          `the sparkles of ${name} did not come into view on ${mapName(way.map)}: no roll spent, not tried again before the reset`
        );
      } else if (result === "no-rolls") {
        return end(NO_TRIP_TEXT["no-rolls"]);
      } else if (result === "unanswered") {
        throw failedBy(
          "no Save said what became of the last roll, so no other was sent"
        );
      } else if (result === "moved-away") {
        deadEnds = 0;
        // The cap on the trip's clicks ends this whatever the game does.
        log(
          "info",
          `the sparkles of ${name} are not where they were, ${rollsLeft()} rolls left: arrive there anew`
        );
      } else if (result === "never-counted") {
        deadEnds++;
        giveUp([next]);
        log("warn", `the rolls for ${name} do not count: leave it out`);
      } else if (result === "too-many-here") {
        if (leftForNow.has(next.observation)) {
          // The game did answer.
          deadEnds = 0;
        } else {
          deadEnds++;
          giveUp([next]);
        }
      } else if (result === "too-many") {
        if (!leftForNow.has(next.observation)) {
          giveUp([next]);
        }
        return end("it sent as many clicks as its rolls allow");
      } else if (result === "stuck") {
        throw failedBy(`the rolls for ${name} stopped counting`);
      }
    }
  };

  return {
    prepare,
    make,
  };
};

export const runObservationTrip = async (deps: TripDeps): Promise<void> => {
  const { log } = deps;
  const research = researchNow(deps);
  if (typeof research === "string") {
    log("warn", `no trip: ${research}`);
    return;
  }
  const trip = createTrip(deps, research);
  const reason = await trip.prepare();
  if (reason !== null) {
    log("info", `no trip: ${reason}`);
    return;
  }
  await goAway(deps, { whereabouts: research.saved().whereabouts }, trip.make);
};
