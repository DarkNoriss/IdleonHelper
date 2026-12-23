// The panel the game shows while the mouse is on an Observation's sparkles:
// "OBSERVATION #27", the roll it needs, "ROLLS LEFT: 9" (#366, #394).

import type { Game, Point, Target } from "../../../game/game";
import { smallText, titleText } from "../../_shared/game-text";

/** The clipboard's edge and "OBSER": above 0.99 there, 0.55 elsewhere. */
export const OBSERVATION_PANEL: Target = {
  image: "ui/map/world-7/research/observation_panel",
  threshold: 0.95,
};

/** The panel's lines, both centred, from the middle of the image: wide enough
 *  for two digits and "NO ROLLS LEFT", and right of the clipboard, whose
 *  paper is as bright as the text. */
const TITLE = { x: -15, y: -3, width: 136 };
const ROLLS = { x: 3, y: 28, width: 104 };

/** The Game window's last column; the panel of an Observation at the right
 *  edge ends close to it. */
const FRAME_WIDTH = 960;

const line = (seen: Point, { x, y, width }: typeof TITLE) => {
  const left = Math.max(0, seen.x + x);
  return {
    x: left,
    y: seen.y + y,
    width: Math.min(width, FRAME_WIDTH - left),
  };
};

export type ObservationPanel = {
  /** The Observation's number as the app counts: one below the panel's. */
  observation: number;
  rollsLeft: number;
};

/** What the panel says; null when none is in view or a line does not read. */
export const readPanel = async (
  game: Pick<Game, "look" | "readText">
): Promise<ObservationPanel | null> => {
  const [seen] = await game.look(OBSERVATION_PANEL);
  if (seen === undefined) {
    return null;
  }
  const title = await game.readText(
    titleText(line(seen.point, TITLE), "capitals")
  );
  const rolls = await game.readText(smallText(line(seen.point, ROLLS)));
  // Whole lines only: a digit that does not read must not make #29 a #2.
  const number = /^OBSERVATION#(\d+)$/.exec(title.text);
  const left = /^(?:(NO)ROLLSLEFT|ROLLSLEFT:(\d+))$/.exec(rolls.text);
  if (number === null || left === null) {
    return null;
  }
  return {
    observation: Number(number[1]) - 1,
    rollsLeft: left[1] === undefined ? Number(left[2]) : 0,
  };
};
