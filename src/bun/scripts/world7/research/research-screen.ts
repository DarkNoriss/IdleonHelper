// The Research screen as the Script sees it (#365): the desk that opens it,
// its rates, and the Research level and points on it.

import type { Game, Point, Target, TextRead } from "../../../game/game";
import { boldText, levelText, titleText } from "../../_shared/game-text";

/** The desk's lamp and its plant: the character can hide one of the two. Both
 *  above 0.999 where they are in view, 0.56 elsewhere. */
const DESK_THRESHOLD = 0.95;
const DESK_LAMP: Target = {
  image: "ui/map/world-7/research/desk_left",
  threshold: DESK_THRESHOLD,
};
const DESK_PLANT: Target = {
  image: "ui/map/world-7/research/desk_right",
  threshold: DESK_THRESHOLD,
};

/** Above 0.999 on the Research screen, 0.76 at most in town. */
const EXIT: Target = {
  image: "ui/map/world-7/research/exit",
  threshold: 0.95,
};

/** From the middle of each to the top of the desk. */
const FROM_LAMP: Point = { x: 31, y: 30 };
const FROM_PLANT: Point = { x: -46, y: -24 };

/** Where to click the desk; null when neither half is in view, or while the
 *  Research screen lies over it: there the click would be one on a Grid
 *  square. */
export const findDesk = async (
  game: Pick<Game, "look">
): Promise<Point | null> => {
  // One Frame tells both, so the screen cannot open in between.
  const { lamp, plant, exit } = await game.look({
    lamp: DESK_LAMP,
    plant: DESK_PLANT,
    exit: EXIT,
  });
  if (exit.length > 0) {
    return null;
  }
  const [seen, off] = lamp[0]
    ? [lamp[0].point, FROM_LAMP]
    : [plant[0]?.point, FROM_PLANT];
  return seen === undefined ? null : { x: seen.x + off.x, y: seen.y + off.y };
};

export const isResearchOpen = async (
  game: Pick<Game, "look">
): Promise<boolean> => (await game.look(EXIT)).length > 0;

type ScreenDeps = {
  game: Pick<Game, "look" | "click">;
  wait: (ms: number) => Promise<void>;
  log: (level: "info" | "warn", msg: string) => void;
  /** False when the game menu is still open after it. */
  clearScreen: () => Promise<boolean>;
};

const EXIT_CLICKS = 3;
/** Longer than the longest stall measured, about 1 s (#292). */
const EXIT_SHOWS_MS = 1500;
const EXIT_POLL_MS = 100;

/** Closes the Research screen by its EXIT when it is open: the game can leave
 *  it open on Escape (seen live, #550). A click is sent again only while the
 *  screen still shows. */
const closeResearch = async ({
  game,
  wait,
  log,
}: ScreenDeps): Promise<void> => {
  let [exit] = await game.look(EXIT);
  if (exit === undefined) {
    return;
  }
  log("info", "the Research screen is still open: click its EXIT");
  for (let clicks = 0; clicks < EXIT_CLICKS; clicks++) {
    await game.click(exit.point);
    for (let waited = 0; waited < EXIT_SHOWS_MS; waited += EXIT_POLL_MS) {
      await wait(EXIT_POLL_MS);
      const [still] = await game.look(EXIT);
      if (still === undefined) {
        return;
      }
      exit = still;
    }
  }
  log(
    "warn",
    `the Research screen is still open after ${EXIT_CLICKS} clicks on its EXIT`
  );
};

/** `deps` with a `clearScreen` that sees the Research screen closed too. */
export const clearingResearch = <Deps extends ScreenDeps>(
  deps: Deps
): Deps => ({
  ...deps,
  clearScreen: async () => {
    const isClear = await deps.clearScreen();
    await closeResearch(deps);
    return isClear;
  },
});

/** The total rate, and the two of the panel of the Observation the mouse is
 *  on. The game shows one or the other. */
export type RateLine = "total" | "research" | "insight";

const LINES: Record<RateLine, { x: number; y: number; width: number }> = {
  total: { x: 640, y: 432, width: 305 },
  research: { x: 705, y: 454, width: 240 },
  insight: { x: 705, y: 472, width: 240 },
};

/** Whole numbers only: a digit that does not read, or the short form from 1e9
 *  up, must not pass for another number. */
const NUMBERS: Record<RateLine, RegExp> = {
  total: /RESEARCH:(\d{1,3}(?:,\d{3})*)XP\/HR/,
  research: /RATE:(\d{1,3}(?:,\d{3})*)XP\/HR/,
  insight: /RATE:(\d{1,3}(?:,\d{3})*)\/HR/,
};

/** "1.23B XP/HR": the letter does not read, and it is right before the unit. */
const SHORT = /(?:RESEARCH|RATE):\d[\d,?]{0,5}\?(?:XP)?\/HR/;

export type LineRead = {
  /** null when the line is not there or does not read. */
  value: number | null;
  /** The line is there, but not in whole numbers: 1e9 or more (game code). */
  short: boolean;
  /** What the place of the line says, for the log. */
  text: string;
  /** The Frame it was read on, by its pixels. */
  frame: TextRead["frame"];
};

export const readLine = async (
  game: Pick<Game, "readText">,
  line: RateLine
): Promise<LineRead> => {
  const { text, frame } = await game.readText(boldText(LINES[line]));
  const number = NUMBERS[line].exec(text)?.[1];
  return {
    value: number === undefined ? null : Number(number.replaceAll(",", "")),
    short: number === undefined && SHORT.test(text),
    text,
    frame,
  };
};

const numberIn = (text: string, pattern: RegExp): number | null => {
  const number = pattern.exec(text)?.[1];
  return number === undefined ? null : Number(number);
};

/** The Research level in the bottom bar, there while the screen is open. */
export const readLevel = async (
  game: Pick<Game, "readText">
): Promise<number | null> => {
  const { text } = await game.readText(levelText({ x: 60, y: 552, width: 55 }));
  return numberIn(text, /^Lv\.(\d+)$/);
};

/** The Research Points left, on the grid's side. */
export const readPoints = async (
  game: Pick<Game, "readText">
): Promise<number | null> => {
  const { text } = await game.readText(
    titleText({ x: 236, y: 449, width: 148 })
  );
  return numberIn(text, /^AvailablePoints:(\d+)$/);
};
