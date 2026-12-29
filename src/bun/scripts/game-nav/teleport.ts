// Teleporting to any map by the world map, sure of where it goes (#408).
//
// On the world map a click can teleport by itself: one on the tab that is
// already shown, or on the point that is already selected, goes to the map
// that is selected. So a tab is clicked only while another one is shown, a
// point only while the title names another map, and neither is clicked a
// second time. The world map can open with another map selected than the
// one the character is on, so the title is read before anything is clicked.
// TELEPORT is clicked only once the title names the map wanted.
//
// The title is the one live word on where the character is. "Current Map: X"
// is shown only while nothing else is selected, so the character is on X.
// "Selected Map: T" says only that it is not on T: the world map opens so,
// with the town of the tab shown last, when a tab was clicked since the map
// was loaded. Selecting the map it is on turns the title to "Current Map".
// See docs/game-data/world-map.md.

import {
  GAME_MAPS,
  mapOfReadName,
  WORLDS,
} from "../../../shared/world-map/maps";
import type { ClassifyRequest, Game, Point } from "../../game/game";
import { titleText } from "../_shared/game-text";
import { MAP_BUTTON, TELEPORT_BUTTON } from "./world-map";

export type Teleporter = {
  game: Game;
  /** Waits; throws when the Run is cancelled. */
  wait: (ms: number) => Promise<void>;
  now: () => number;
  /** Closes whatever panel or message is open; false when the game menu is
   *  still open after it. */
  clearScreen: () => Promise<boolean>;
  /** How many tabs the world map has for this character. */
  worlds: number;
};

/** The highest world's tab, and the way down to the next. */
const TOP_TAB: Point = { x: 38, y: 86 };
const TAB_STEP = 32;

const TITLE_REQUEST = titleText({ x: 95, y: 49, width: 330 });

/** The bright pixels of each tab: about 300 or more on the one that is shown,
 *  none on the others, which the game darkens. */
const TABS_REQUEST: ClassifyRequest = {
  regions: Array.from({ length: WORLDS }, (_, i) => ({
    x: 6,
    y: TOP_TAB.y - 8 + i * TAB_STEP,
    width: 64,
    height: 17,
  })),
  templates: [],
  matcher: {
    kind: "hsv",
    lower: { h: 0, s: 0, v: 225 },
    upper: { h: 180, s: 255, v: 255 },
  },
};
const SHOWN_TAB_PIXELS = 150;

const POLL_MS = 150;
const MAP_OPENS_MS = 3000;
const CLICK_SHOWS_MS = 2000;
const MAP_CLOSES_MS = 3000;
/** From the closed world map until the new map stands still. */
const ARRIVAL_SETTLE_MS = 2500;
const ARRIVAL_MS = 15_000;
const SELECT_TRIES = 3;

/** The world map's title: the map the character is on, or another one that is
 *  selected. */
export type MapTitle = { kind: "current" | "selected"; map: number };

/** The title now; null while the world map is closed, or when no one map has
 *  the name as it reads. */
export const readMapTitle = async (
  game: Pick<Game, "readText">
): Promise<MapTitle | null> => {
  const { text } = await game.readText(TITLE_REQUEST);
  const match = /^(Current|Selected)Map:(.+)$/.exec(text);
  const map = match === null ? null : mapOfReadName(match[2]!);
  return match === null || map === null
    ? null
    : { kind: match[1] === "Current" ? "current" : "selected", map };
};

const names = (title: MapTitle | null, map: number): boolean =>
  title?.map === map;

/** The world whose tab is shown; null when not just one is. */
export const shownWorld = async ({
  game,
  worlds,
}: Pick<Teleporter, "game" | "worlds">): Promise<number | null> => {
  const tabs = await game.classify(TABS_REQUEST);
  const shown = tabs.flatMap(({ nonZeroPixels }, i) =>
    nonZeroPixels >= SHOWN_TAB_PIXELS ? [i] : []
  );
  return shown.length === 1 ? worlds - shown[0]! : null;
};

/** Asks until it is answered with something, or null after `forMs`. */
const until = async <T>(
  { wait, now }: Teleporter,
  forMs: number,
  ask: () => Promise<T | null>
): Promise<T | null> => {
  const end = now() + forMs;
  for (;;) {
    const answer = await ask();
    if (answer !== null || now() >= end) {
      return answer;
    }
    await wait(POLL_MS);
  }
};

const openWorldMap = async (
  teleporter: Teleporter
): Promise<MapTitle | null> => {
  const { game, clearScreen } = teleporter;
  await clearScreen();
  if ((await game.clickWhenSeen(MAP_BUTTON)) === null) {
    return null;
  }
  return until(teleporter, MAP_OPENS_MS, () => readMapTitle(game));
};

/** On the open world map with `title`: "closed" when the click on the map's
 *  own point does not select it; null when the world map does not read, which
 *  says nothing of the map. */
const selectFrom = async (
  teleporter: Teleporter,
  map: number,
  title: MapTitle | null
): Promise<MapTitle["kind"] | "closed" | null> => {
  const { game, worlds } = teleporter;
  const target = GAME_MAPS.get(map);
  if (!target?.point || target.world > worlds) {
    return "closed";
  }
  if (title === null) {
    return null;
  }
  if (names(title, map)) {
    return title.kind;
  }
  const wanted = () =>
    until(teleporter, CLICK_SHOWS_MS, async () => {
      const now = await readMapTitle(game);
      return names(now, map) ? now : null;
    });
  const shown = await shownWorld(teleporter);
  if (shown === null) {
    return null;
  }
  if (shown !== target.world) {
    await game.click({
      x: TOP_TAB.x,
      y: TOP_TAB.y + (worlds - target.world) * TAB_STEP,
    });
    const isShown = await until(teleporter, CLICK_SHOWS_MS, async () =>
      (await shownWorld(teleporter)) === target.world ? true : null
    );
    if (isShown === null) {
      return null;
    }
    // The tab selected its town, and the title may be a Frame behind.
    await teleporter.wait(POLL_MS);
    const now = await readMapTitle(game);
    if (names(now, map)) {
      return now!.kind;
    }
  }
  await game.click(target.point);
  const selected = await wanted();
  if (selected !== null) {
    return selected.kind;
  }
  return (await readMapTitle(game)) === null ? null : "closed";
};

/**
 * Opens the world map and selects a map: "current" when the character is on
 * it, "selected" when it is elsewhere, "closed" when the map cannot be
 * selected, "unread" when no try could read the world map so far. The world map
 * stays open.
 */
export const selectMap = async (
  teleporter: Teleporter,
  map: number
): Promise<"current" | "selected" | "closed" | "unread"> => {
  if (!GAME_MAPS.get(map)?.point) {
    return "closed";
  }
  // A new try opens the world map anew instead of clicking again.
  let isClosed = false;
  for (let tries = 0; tries < SELECT_TRIES; tries++) {
    const kind = await selectFrom(
      teleporter,
      map,
      await openWorldMap(teleporter)
    );
    if (kind === "current" || kind === "selected") {
      return kind;
    }
    isClosed = kind === "closed";
  }
  return isClosed ? "closed" : "unread";
};

/** "unread": the world map did not tell, which says nothing. */
export type OnMap = "here" | "elsewhere" | "unread";

/** Whether the character is on a map, by the world map. Under a title that
 *  names a third map the map asked for is selected, which sends no TELEPORT;
 *  one that cannot be selected then is not told. */
export const lookOnMap = async (
  teleporter: Teleporter,
  map: number
): Promise<OnMap> => {
  const title = await openWorldMap(teleporter);
  const kind =
    title === null || title.kind === "current" || title.map === map
      ? null
      : await selectFrom(teleporter, map, title);
  await teleporter.clearScreen();
  if (title === null) {
    return "unread";
  }
  if (title.kind === "current" || title.map === map) {
    return title.kind === "current" && title.map === map ? "here" : "elsewhere";
  }
  if (kind === "current") {
    return "here";
  }
  return kind === "selected" ? "elsewhere" : "unread";
};

/** "unknown": the world map reads, but does not name the character's map. */
export type Whereabout = number | "unknown" | "unread";

/**
 * The map the character is on, by the world map. `guess` is where it should
 * be, by the Save or by the last TELEPORT: under a title that names another
 * map selected, only a guess that is right can be confirmed.
 */
export const whereAmI = async (
  teleporter: Teleporter,
  guess: number | null
): Promise<Whereabout> => {
  const title = await openWorldMap(teleporter);
  const kind =
    title === null ||
    title.kind === "current" ||
    guess === null ||
    guess === title.map
      ? null
      : await selectFrom(teleporter, guess, title);
  await teleporter.clearScreen();
  if (title === null) {
    return "unread";
  }
  if (title.kind === "current") {
    return title.map;
  }
  return kind === "current" && guess !== null ? guess : "unknown";
};

/** The same for who takes an unread world map as another map. */
export const isOnMap = async (
  teleporter: Teleporter,
  map: number
): Promise<boolean> => (await lookOnMap(teleporter, map)) === "here";

/** "here" when it was there already; "stayed" when TELEPORT did nothing, as
 *  with no teleport left. */
export type TeleportResult =
  | "arrived"
  | "here"
  | "closed"
  | "unread"
  | "stayed";

/** Teleports to a map. "arrived" means the world map has closed and a map is
 *  on screen: which one is the caller's to check. */
export const teleportTo = async (
  teleporter: Teleporter,
  map: number
): Promise<TeleportResult> => {
  const { game, wait, clearScreen } = teleporter;
  const selected = await selectMap(teleporter, map);
  if (selected !== "selected") {
    await clearScreen();
    return selected === "current" ? "here" : selected;
  }
  await game.click(TELEPORT_BUTTON);
  const closed = await until(teleporter, MAP_CLOSES_MS, async () =>
    (await readMapTitle(game)) === null ? true : null
  );
  if (closed === null) {
    await clearScreen();
    return "stayed";
  }
  await wait(ARRIVAL_SETTLE_MS);
  await game.waitFor(MAP_BUTTON, { timeoutMs: ARRIVAL_MS });
  return "arrived";
};
