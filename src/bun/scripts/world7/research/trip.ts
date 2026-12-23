// The `observations` mode: one Observation trip (#408, ADR 0055). It takes the
// active character to the map of a missing Observation, uses the day's
// Observation rolls there, goes on to the next after a find, and brings the
// character back to its map with AUTO as it was.
//
// A roll cannot be taken back, so one is sent only while the panel of the
// Observation expected is in view with a roll left, and never again before the
// last one is accounted for.

import { parseResearch } from "../../../../parsers/research";
import { parseTravel } from "../../../../parsers/travel";
import { errorMessage } from "../../../../shared/error-message";
import { OBSERVATIONS } from "../../../../shared/research/tables";
import {
  type MissingOne,
  missingOnes,
  NO_TRIP_TEXT,
  type NotOnTrip,
  noTripReason,
  openWorlds,
  characterOf,
  type Way,
  wayTo,
} from "../../../../shared/research/trip";
import { GAME_MAPS, townOf } from "../../../../shared/research/world-map";
import { CLOUD_WRITE_INTERVAL_MS } from "../../../../shared/save-lag";
import type { ResearchData } from "../../../../types/research";
import type { TravelData } from "../../../../types/travel";
import type { Game, Point } from "../../../game/game";
import type { RunSave } from "../../../save/run-save";
import type { SaveSnapshot } from "../../../save/save-holder";
import { OperationCancelledError } from "../../../utils/cancellation-token";
import { readAuto, setAuto } from "../../game-nav/auto";
import {
  isOnMap,
  selectMap,
  teleportTo,
  type Traveller,
} from "../../game-nav/teleport";
import { nextReset, type ResearchTripMemory, type SavedRolls } from "./memory";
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
const PANEL_SHOWS_MS = 1500;

/** Where to try for the sparkles: they answer about 44 pixels to each side. */
const AROUND: readonly Point[] = [
  { x: 0, y: 0 },
  { x: 0, y: -40 },
  { x: 0, y: 40 },
  { x: -40, y: 0 },
  { x: 40, y: 0 },
];

/** The count drops about 0.7 s after a roll. */
const ROLL_COUNTS_MS = 4000;
/** After a miss the sparkles take no roll for 0.75 s. */
const AFTER_MISS_MS = 1000;
const LOST_CLICKS = 3;

/** The walk to sparkles that are never in view on arrival. */
const WALK_MS = 6000;

/** A Save for a change made now: the game writes one every few minutes. */
const NEWER_SAVE_MS = CLOUD_WRITE_INTERVAL_MS + 60_000;

/** A character that died gets up within ten minutes. */
const HOME_TRIES = 25;
const HOME_RETRY_MS = 30_000;
const AUTO_TRIES = 3;
const AUTO_SETTLE_MS = 500;

const NOT_ON_TRIP_TEXT: Record<NotOnTrip, string> = {
  portal: "its map is not on the world map: it is yours to find",
  panel: "its panel is behind the top of the window: it is yours to find",
  closed: "the character has not opened the way to its map",
  "no-way": "the map the character must come from is not open to it",
  "not-seen":
    "its sparkles did not come into view today, so it is not tried again before the reset",
};

const mapName = (map: number): string =>
  GAME_MAPS.get(map)?.name ?? `map ${map}`;
const nameOf = (observation: number): string =>
  OBSERVATIONS[observation]?.name ?? `Observation ${observation + 1}`;

type Known = {
  research: ResearchData;
  travel: TravelData | null;
  saved: SavedRolls;
};

/** A few milliseconds' work: only Research and the travel keys are parsed. */
const knownFrom = (
  { save, receivedAt }: SaveSnapshot,
  now: number
): Known | null => {
  const research = parseResearch(save);
  return research === null
    ? null
    : {
        research,
        travel: parseTravel(save),
        saved: {
          left: research.rollsLeft,
          receivedAt,
          resetAt: nextReset(research.gameClock, research.secondsToReset, now),
        },
      };
};

/** How the rolls at one Observation ended. */
type RollsEnd = "found" | "no-rolls" | "unanswered" | "stuck" | "not-seen";

export const runObservationTrip = async (deps: TripDeps): Promise<void> => {
  const { game, save, memory, log, wait, now, clearScreen } = deps;

  const first = save.latest();
  const start = first && knownFrom(first, now());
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
    const read = knownFrom(newer, now());
    if (read !== null) {
      snapshot = newer;
      known = read;
    }
    return read;
  };
  const rollsLeft = () => memory.rollsLeft(known.saved, now());
  /** Given up for this trip only: the point did not take a click. */
  const givenUp = new Set<number>();
  const missingFrom = (map: number | null): MissingOne[] =>
    missingOnes(
      known.research,
      known.travel && { ...known.travel, currentMap: map },
      memory.trip(now())
    ).filter(({ observation }) => !givenUp.has(observation));
  /** Why there is nothing to do now; null when there is. */
  const nothingToDo = (missing: readonly MissingOne[]): string | null => {
    const reason = noTripReason(
      characterOf(known.research, known.travel),
      missing,
      rollsLeft()
    );
    return reason === null ? null : NO_TRIP_TEXT[reason];
  };

  const plan = missingFrom(known.travel?.currentMap ?? null);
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

  const traveller: Traveller = {
    game,
    wait,
    clearScreen,
    worlds: openWorlds(known.travel!),
  };

  // ── The character's own map ──────────────────────────────────────────────

  /** The map to come back to, confirmed on the world map; null when the Save
   *  is old and no newer one came. */
  const findHome = async (): Promise<{
    map: number;
    hasPoint: boolean;
  } | null> => {
    for (let tries = 0; ; tries++) {
      const map = known.travel?.currentMap ?? null;
      if (map === null) {
        return null;
      }
      const hasPoint = Boolean(GAME_MAPS.get(map)?.point);
      const seen = hasPoint ? await selectMap(traveller, map) : "closed";
      await clearScreen();
      if (seen === "current") {
        return { map, hasPoint };
      }
      if (seen === "closed" && (await isOnMap(traveller, map))) {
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
      if (newer === null || take(newer) === null || known.travel === null) {
        return null;
      }
      traveller.worlds = openWorlds(known.travel);
    }
  };

  const home = await findHome();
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
  const end = home.hasPoint ? home.map : townOf(traveller.worlds);
  if (!home.hasPoint) {
    log(
      "warn",
      `${mapName(home.map)} is not a map the world map can teleport to: the trip cannot bring the character back there and ends on ${mapName(end)}`
    );
  }

  // ── AUTO ─────────────────────────────────────────────────────────────────

  /** Sets AUTO and looks that it is so. */
  const keepAuto = async (state: "on" | "off"): Promise<void> => {
    for (let tries = 0; tries < AUTO_TRIES; tries++) {
      if ((await readAuto(game)) === state) {
        return;
      }
      await setAuto(state, game);
      await wait(AUTO_SETTLE_MS);
    }
    if ((await readAuto(game)) !== state) {
      throw new Error(`AUTO could not be turned ${state}`);
    }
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
      for (let waited = 0; waited <= PANEL_SHOWS_MS; waited += POLL_MS) {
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

  /** What became of a roll that took the panel away: a Save that counts it
   *  says; null when none came. */
  const askSave = async (
    observation: number,
    before: number
  ): Promise<"found" | "missed" | null> => {
    const deadline = now() + NEWER_SAVE_MS;
    while (now() < deadline) {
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
      if (known.research.observations[observation]?.found) {
        return "found";
      }
      const left = known.research.rollsLeft;
      if (left !== null && left < before) {
        return "missed";
      }
    }
    return null;
  };

  const rollFor = async ({
    observation,
    at: middle,
  }: { observation: number } & Pick<Way, "at">): Promise<RollsEnd> => {
    let shown = await showPanel(observation, middle);
    let lost = 0;
    let rolled = 0;
    while (shown !== null) {
      const { at } = shown;
      const before = shown.panel.rollsLeft;
      memory.sawRolls(before, now(), known.saved.resetAt);
      if (before < 1) {
        return "no-rolls";
      }
      // One look right before the click: the panel is still this one.
      const still = await readPanel(game);
      if (still?.observation !== observation || still.rollsLeft !== before) {
        if (++lost >= LOST_CLICKS) {
          return "stuck";
        }
        shown = await showPanel(observation, middle);
        continue;
      }
      await game.click(at);

      let gone = 0;
      let after: ObservationPanel | null = null;
      for (let waited = 0; waited < ROLL_COUNTS_MS; waited += POLL_MS) {
        await wait(POLL_MS);
        after = await readPanel(game);
        gone = after === null ? gone + 1 : 0;
        if (gone >= 3 || (after !== null && after.rollsLeft !== before)) {
          break;
        }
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
        memory.sawRolls(after.rollsLeft, now(), known.saved.resetAt);
        log(
          "info",
          `roll ${rolled} for ${nameOf(observation)} missed, ${after.rollsLeft} left`
        );
        shown = { panel: after, at };
        await wait(AFTER_MISS_MS);
        continue;
      }

      // The panel is gone: a find, or something else took it away.
      memory.sawRolls(before - 1, now(), known.saved.resetAt);
      log(
        "info",
        "the panel went away after the roll: wait for a Save to say what it was"
      );
      const answer = await askSave(observation, before);
      if (answer === null) {
        return "unanswered";
      }
      memory.sawRolls(
        known.research.rollsLeft ?? before - 1,
        now(),
        known.saved.resetAt
      );
      if (answer === "found") {
        memory.foundOne(observation, now());
        return "found";
      }
      rolled++;
      log("info", `the Save says the roll missed, ${rollsLeft()} left`);
      shown = await showPanel(observation, middle);
    }
    return rolled > 0 ? "stuck" : "not-seen";
  };

  // ── The way ──────────────────────────────────────────────────────────────

  let at = home.map;
  /** For the log, also while it is between two maps. */
  let place = mapName(at);
  let hasLeft = false;

  /** Teleports one step; null when the character now stands on `map`. */
  const step = async (map: number): Promise<"closed" | "stayed" | null> => {
    hasLeft = true;
    place = `${mapName(at)} or ${mapName(map)}`;
    const result = await teleportTo(traveller, map);
    if (result === "closed" || result === "stayed") {
      return result;
    }
    at = map;
    place = mapName(at);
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
      if (!(await isOnMap(traveller, stop))) {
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
      place = `${mapName(at)} or ${mapName(end)}`;
      for (let tries = 1; ; tries++) {
        const result = await teleportTo(traveller, end);
        if (
          result === "here" ||
          (result === "arrived" && (await isOnMap(traveller, end)))
        ) {
          break;
        }
        if (tries >= HOME_TRIES) {
          throw new Error(
            `the character could not be brought back to ${mapName(end)}: it is on ${mapName(at)}`
          );
        }
        log("warn", `not back on ${mapName(end)} yet: try again`);
        await wait(HOME_RETRY_MS);
      }
      at = end;
      place = mapName(at);
      log("info", `the character is on ${mapName(end)}`);
    }
    await keepAuto(autoBefore);
  };

  const makeTrip = async (): Promise<string> => {
    for (;;) {
      const missing = missingFrom(at);
      const over = nothingToDo(missing);
      if (over !== null) {
        return over;
      }
      const next = missing.find(({ notOnTrip }) => notOnTrip === null)!;
      const way = wayTo(known.travel!, next.observation, at)!;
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
        if (!(await isOnMap(traveller, way.map))) {
          return `the character did not get to ${mapName(way.map)}`;
        }
        memory.didNotSee(next.observation, now(), known.saved.resetAt);
        log(
          "warn",
          `the sparkles of ${name} did not come into view on ${mapName(way.map)}: no roll spent, not tried again before the reset`
        );
      } else if (result === "unanswered") {
        return "no Save said what became of the last roll, so no other was sent";
      } else if (result === "stuck") {
        return `the rolls for ${name} stopped counting`;
      }
    }
  };

  const autoBefore = await readAuto(game);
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
