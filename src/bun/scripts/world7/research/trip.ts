// The `observations` mode: one Observation trip (#408, ADR 0055). It takes the
// active character to the map of a missing Observation, uses the day's
// Observation rolls there, goes on to the next after a find, and brings the
// character back to its map with AUTO as it was.
//
// A roll cannot be taken back, so one is sent only while the panel of the
// Observation expected is in view with a roll left, and never again before the
// last one is accounted for.

import { parseResearch } from "../../../../parsers/research";
import { parseWhereabouts } from "../../../../parsers/whereabouts";
import { errorMessage } from "../../../../shared/error-message";
import { OBSERVATIONS } from "../../../../shared/research/tables";
import {
  type MissingOne,
  missingOnes,
  NO_TRIP_TEXT,
  NOT_ON_TRIP_TEXT,
  noTripReason,
  openWorlds,
  characterOf,
  type Way,
  wayTo,
} from "../../../../shared/research/trip";
import { GAME_MAPS, townOf } from "../../../../shared/research/world-map";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { ResearchData } from "../../../../types/research";
import type { Whereabouts } from "../../../../types/whereabouts";
import type { Game, Point } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { readAuto, setAuto } from "../../game-nav/auto";
import {
  isOnMap,
  selectMap,
  teleportTo,
  type Teleporter,
} from "../../game-nav/teleport";
import {
  nextReset,
  type OpenRoll,
  type ResearchTripMemory,
  type SavedRolls,
} from "./memory";
import { type ObservationPanel, readPanel } from "./panel";

export type TripDeps = {
  game: Game;
  save: RunSave;
  memory: ResearchTripMemory;
  log: (level: "info" | "warn" | "error", msg: string) => void;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
  /** Closes whatever panel or message is open. */
  clearScreen: () => Promise<void>;
};

/** On the HP bars, where a click does nothing. The game took a mouse move
 *  over the sparkles only after a click (#394). */
const HARMLESS: Point = { x: 280, y: 540 };
const CLICK_SETTLE_MS = 300;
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

/** The walk to sparkles that are never in view on arrival. */
const WALK_MS = 6000;

/** A Save for a change made now: the game writes one every few minutes. */
const NEWER_SAVE_MS = CLOUD_WRITE_INTERVAL_MS + 60_000;

/** A character that died gets up within ten minutes (game code, #394). */
const HOME_TRIES = 25;
/** A game or backend that is gone does not come back by waiting. */
const HOME_ERRORS = 3;
const HOME_RETRY_MS = 30_000;
const AUTO_CLICKS = 3;
/** How long the button may take to show a click. Seen live (#411): two clicks
 *  did not show within half a second. */
const AUTO_SHOWS_MS = 2000;
const AUTO_POLL_MS = 150;

const mapName = (map: number): string =>
  GAME_MAPS.get(map)?.name ?? `map ${map}`;
const nameOf = (observation: number): string =>
  OBSERVATIONS[observation]?.name ?? `Observation ${observation + 1}`;

type Known = {
  research: ResearchData;
  whereabouts: Whereabouts | null;
  saved: SavedRolls;
};

/** A few milliseconds' work: only Research and the whereabouts keys are parsed. */
const knownFrom = ({ save, receivedAt }: SaveSnapshot): Known | null => {
  const research = parseResearch(save);
  return research === null
    ? null
    : {
        research,
        whereabouts: parseWhereabouts(save),
        saved: {
          left: research.rollsLeft,
          receivedAt,
        },
      };
};

/** How the rolls at one Observation ended. */
type RollsEnd = "found" | "no-rolls" | "unanswered" | "stuck" | "not-seen";

export const runObservationTrip = async (deps: TripDeps): Promise<void> => {
  const { game, save, memory, log, wait, now, clearScreen } = deps;

  const first = save.latest();
  const start = first && knownFrom(first);
  if (!first || !start) {
    log(
      "warn",
      first
        ? "no trip: the Save holds no Research"
        : "no trip: no Save yet, sign in to sync one"
    );
    return;
  }

  let snapshot = first;
  let known = start;
  const take = (newer: SaveSnapshot): Known | null => {
    const read = knownFrom(newer);
    if (read !== null) {
      snapshot = newer;
      known = read;
    }
    return read;
  };
  /** The next reset from now: one may pass during the trip. */
  const resetAt = () =>
    nextReset(
      snapshot.lastUpdated ?? snapshot.receivedAt,
      known.research.secondsToReset,
      now()
    );
  const rollsLeft = () => memory.rollsLeft(known.saved, now());
  /** Not tried again in this trip, whatever the memory keeps. */
  const givenUp = new Set<number>();
  const missingFrom = (map: number | null): MissingOne[] =>
    missingOnes(
      known.research,
      known.whereabouts && { ...known.whereabouts, currentMap: map },
      memory.trip(now())
    ).filter(({ observation }) => !givenUp.has(observation));
  /** Why there is nothing to do now; null when there is. */
  const nothingToDo = (missing: readonly MissingOne[]): string | null => {
    const reason = noTripReason(
      characterOf(known.research, known.whereabouts),
      missing,
      rollsLeft()
    );
    return reason === null ? null : NO_TRIP_TEXT[reason];
  };

  /** What the newest Save says of a roll; null when it cannot know yet. */
  const answerTo = ({
    observation,
    before,
    sentAt,
  }: OpenRoll): "found" | "missed" | null => {
    if (snapshot.receivedAt <= sentAt) {
      return null;
    }
    if (known.research.observations[observation]?.found) {
      return "found";
    }
    const { rollsLeft: left } = known.research;
    // Written long after it with as many rolls: the game never took the roll.
    return (left !== null && left < before) ||
      snapshot.receivedAt >= sentAt + CLOUD_WRITE_INTERVAL_MS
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
      const newer = await save.waitForNewer(snapshot.receivedAt, {
        timeoutMs: deadline - now(),
      });
      if (newer === null) {
        return null;
      }
      if (take(newer) === null) {
        snapshot = newer;
        continue;
      }
      answer = answerTo(roll);
    }
    if (answer === null) {
      return null;
    }
    memory.sawRolls(
      known.research.rollsLeft ?? roll.before - 1,
      now(),
      resetAt()
    );
    if (answer === "found") {
      memory.foundOne(roll.observation, now());
    }
    memory.rollAnswered();
    return answer;
  };

  let plan = missingFrom(known.whereabouts?.currentMap ?? null);
  const open = memory.openRoll();
  if (open !== null && nothingToDo(plan) === null) {
    log(
      "info",
      "what became of the last roll is not known: wait for a Save to say"
    );
    if ((await settleRoll(open)) === null) {
      log("warn", "no trip: no Save says yet what became of the last roll");
      return;
    }
    plan = missingFrom(known.whereabouts?.currentMap ?? null);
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
  if (reason !== null) {
    log("info", `no trip: ${reason}`);
    return;
  }

  const teleporter: Teleporter = {
    game,
    wait,
    now,
    clearScreen,
    worlds: openWorlds(known.whereabouts!),
  };

  // ── The character's own map ──────────────────────────────────────────────

  /** The map to come back to, confirmed on the world map; null when the Save
   *  is old and no newer one came. */
  const findHome = async (): Promise<{
    map: number;
    hasPoint: boolean;
  } | null> => {
    for (let tries = 0; ; tries++) {
      const map = known.whereabouts?.currentMap ?? null;
      if (map === null) {
        return null;
      }
      const hasPoint = Boolean(GAME_MAPS.get(map)?.point);
      const seen = hasPoint ? await selectMap(teleporter, map) : "closed";
      await clearScreen();
      if (seen === "current") {
        return { map, hasPoint };
      }
      if (seen === "closed" && (await isOnMap(teleporter, map))) {
        return { map, hasPoint: false };
      }
      if (tries > 0) {
        return null;
      }
      log(
        "info",
        `the character is not on ${mapName(map)}, where the Save has it: the Save is old, wait for a newer one`
      );
      const newer = await save.waitForNewer(snapshot.receivedAt, {
        timeoutMs: NEWER_SAVE_MS,
      });
      if (
        newer === null ||
        take(newer) === null ||
        known.whereabouts === null
      ) {
        return null;
      }
      teleporter.worlds = openWorlds(known.whereabouts);
    }
  };

  /** A stop before the trip has left says where the character is too. */
  const beforeLeaving = async <T>(ask: () => Promise<T>): Promise<T> => {
    try {
      return await ask();
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        const map = known.whereabouts?.currentMap ?? null;
        log(
          "warn",
          `stopped before the trip left: the character is where it was, on ${map === null ? "a map the Save does not name" : mapName(map)} by the Save`
        );
      }
      throw error;
    }
  };

  const home = await beforeLeaving(findHome);
  if (home === null) {
    log(
      "warn",
      "no trip: which map the character is on is not certain, so it could not be brought back"
    );
    return;
  }
  const changed = nothingToDo(missingFrom(home.map));
  if (changed !== null) {
    log("info", `no trip: ${changed}`);
    return;
  }
  /** Where the trip ends. */
  const end = home.hasPoint ? home.map : townOf(teleporter.worlds);
  if (!home.hasPoint) {
    log(
      "warn",
      `${mapName(home.map)} is not a map the world map can teleport to: the trip cannot bring the character back there and ends on ${mapName(end)}`
    );
  }

  // ── AUTO ─────────────────────────────────────────────────────────────────

  /** Sets AUTO and looks that it is so. A click switches AUTO over, and the
   *  button may show it late: another click too soon would undo the first. */
  const keepAuto = async (state: "on" | "off"): Promise<void> => {
    if ((await readAuto(game)) === state) {
      return;
    }
    for (let clicks = 0; clicks < AUTO_CLICKS; clicks++) {
      await setAuto(state, game);
      const end = now() + AUTO_SHOWS_MS;
      do {
        await wait(AUTO_POLL_MS);
        if ((await readAuto(game)) === state) {
          return;
        }
      } while (now() < end);
    }
    throw new Error(
      `AUTO could not be turned ${state}: ${AUTO_CLICKS} clicks did not show`
    );
  };

  // ── Rolling ──────────────────────────────────────────────────────────────

  /** Puts the mouse on the sparkles until their panel shows. */
  const showPanel = async (
    observation: number,
    middle: Point
  ): Promise<{ panel: ObservationPanel; at: Point } | null> => {
    const tryAt = async (at: Point, how: "hover" | "scroll") => {
      await game.click(HARMLESS);
      await wait(CLICK_SETTLE_MS);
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
    let shown = await showPanel(observation, middle);
    let lost = 0;
    let rolled = 0;
    /** The last roll that left the count: a miss, or a find that shows late. */
    let counted: OpenRoll | null = null;
    /** A roll after which the panel went: null when it missed. */
    const afterPanel = async (roll: OpenRoll): Promise<RollsEnd | null> => {
      log(
        "info",
        "the panel went away after the roll: wait for a Save to say what it was"
      );
      memory.rollSent(roll);
      const answer = await settleRoll(roll);
      if (answer !== "missed") {
        return answer ?? "unanswered";
      }
      log("info", `the Save says the roll missed, ${rollsLeft()} left`);
      return null;
    };
    while (shown !== null) {
      const { at } = shown;
      const before = shown.panel.rollsLeft;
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
      if (
        still === null &&
        counted !== null &&
        (await panelGoes(FIND_SHOWS_MS))
      ) {
        const end = await afterPanel(counted);
        if (end !== null) {
          return end;
        }
        counted = null;
        shown = await showPanel(observation, middle);
        continue;
      }
      if (still?.observation !== observation || still.rollsLeft !== before) {
        if (++lost >= LOST_CLICKS) {
          return "stuck";
        }
        shown = await showPanel(observation, middle);
        continue;
      }
      const roll = { observation, before, sentAt: now() };
      memory.rollSent(roll);
      await game.click(at);

      let gone = 0;
      let after: ObservationPanel | null = null;
      const until = now() + ROLL_COUNTS_MS;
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
      if (after !== null) {
        memory.rollAnswered();
      }
      if (after !== null && after.rollsLeft === before) {
        lost++;
        log(
          "warn",
          `the roll was not counted after ${ROLL_COUNTS_MS / 1000} s`
        );
        if (lost >= LOST_CLICKS) {
          return "stuck";
        }
        continue;
      }
      if (after !== null) {
        lost = 0;
        rolled++;
        memory.sawRolls(after.rollsLeft, now(), resetAt());
        log(
          "info",
          `roll ${rolled} for ${nameOf(observation)} sent, ${after.rollsLeft} left`
        );
        counted = roll;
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
      rolled++;
      counted = null;
      shown = await showPanel(observation, middle);
    }
    return rolled > 0 ? "stuck" : "not-seen";
  };

  // ── The way ──────────────────────────────────────────────────────────────

  let standsOn = home.map;
  /** For the log, also while it is between two maps. */
  let place = mapName(standsOn);
  let hasLeft = false;

  /** Teleports one step; null when the character now stands on `map`. */
  const step = async (map: number): Promise<"closed" | "stayed" | null> => {
    hasLeft = true;
    place = `${mapName(standsOn)} or ${mapName(map)}`;
    const result = await teleportTo(teleporter, map);
    if (result === "closed" || result === "stayed") {
      return result;
    }
    standsOn = map;
    place = mapName(standsOn);
    await keepAuto("off");
    return null;
  };

  const goTo = async ({
    stop,
    map,
    walk,
  }: Way): Promise<"closed" | "stayed" | null> => {
    if (stop !== null) {
      log(
        "info",
        `go to ${mapName(stop)} first: from there the sparkles are in view`
      );
      const failed = await step(stop);
      if (failed !== null) {
        return failed;
      }
      if (!(await isOnMap(teleporter, stop))) {
        return "stayed";
      }
    }
    log("info", `go to ${mapName(map)}`);
    const failed = await step(map);
    if (failed === null && walk !== null) {
      await game.click(walk);
      await wait(WALK_MS);
    }
    return failed;
  };

  const goHome = async (): Promise<void> => {
    if (hasLeft) {
      place = `${mapName(standsOn)} or ${mapName(end)}`;
      let errors = 0;
      const isHome = async (): Promise<boolean> => {
        try {
          const result = await teleportTo(teleporter, end);
          return (
            result === "here" ||
            (result === "arrived" && (await isOnMap(teleporter, end)))
          );
        } catch (error) {
          if (error instanceof OperationCancelledError) {
            throw error;
          }
          errors++;
          log("warn", `the way home failed: ${errorMessage(error)}`);
          return false;
        }
      };
      for (let tries = 1; !(await isHome()); tries++) {
        if (tries >= HOME_TRIES || errors >= HOME_ERRORS) {
          const auto = await keepAuto(autoBefore).then(
            () => `AUTO is ${autoBefore} again`,
            (error: unknown) => {
              if (error instanceof OperationCancelledError) {
                throw error;
              }
              return errorMessage(error);
            }
          );
          throw new Error(
            `the character could not be brought back to ${mapName(end)}: it is on ${mapName(standsOn)}, and ${auto}`
          );
        }
        log("warn", `not back on ${mapName(end)} yet: try again`);
        await wait(HOME_RETRY_MS);
      }
      standsOn = end;
      place = mapName(standsOn);
      log("info", `the character is on ${mapName(end)}`);
    }
    await keepAuto(autoBefore);
  };

  const makeTrip = async (): Promise<string> => {
    for (;;) {
      const missing = missingFrom(standsOn);
      const over = nothingToDo(missing);
      if (over !== null) {
        return over;
      }
      const next = missing.find(({ notOnTrip }) => notOnTrip === null)!;
      const way = wayTo(known.whereabouts!, next.observation, standsOn)!;
      const name = nameOf(next.observation);
      log("info", `for ${name}, which a roll of ${next.roll} finds`);
      const failed = await goTo(way);
      if (failed === "stayed") {
        return `TELEPORT did not take the character to ${mapName(way.map)}: no teleport left, or the game is not answering`;
      }
      if (failed === "closed") {
        givenUp.add(next.observation);
        log(
          "warn",
          `${mapName(way.map)} cannot be selected on the world map: leave out ${name}`
        );
        continue;
      }
      const result = await rollFor({
        observation: next.observation,
        at: way.at,
      });
      if (result === "found") {
        log("info", `found ${name}, ${rollsLeft()} rolls left`);
      } else if (result === "not-seen") {
        if (!(await isOnMap(teleporter, way.map))) {
          return `the character did not get to ${mapName(way.map)}`;
        }
        givenUp.add(next.observation);
        memory.didNotSee(next.observation, now(), resetAt());
        log(
          "warn",
          `the sparkles of ${name} did not come into view on ${mapName(way.map)}: no roll spent, not tried again before the reset`
        );
      } else if (result === "no-rolls") {
        return NO_TRIP_TEXT["no-rolls"];
      } else if (result === "unanswered") {
        return "no Save said what became of the last roll, so no other was sent";
      } else if (result === "stuck") {
        return `the rolls for ${name} stopped counting`;
      }
    }
  };

  const autoBefore = await beforeLeaving(() => readAuto(game));
  try {
    try {
      await keepAuto("off");
      log("info", `the trip is over: ${await makeTrip()}`);
    } catch (error) {
      if (error instanceof OperationCancelledError) {
        throw error;
      }
      log(
        "error",
        `the trip failed on ${place}, bring the character back: ${errorMessage(error)}`
      );
      await goHome();
      throw error;
    }
    await goHome();
  } catch (error) {
    // A stop sends no more input: the log says how things were left.
    if (error instanceof OperationCancelledError) {
      log(
        "warn",
        `stopped with the character on ${place}: its own map is ${mapName(home.map)}, and AUTO was ${autoBefore}`
      );
    }
    throw error;
  }
};
