// The Research screen's shapes mode as the Script sees it (#365): the panel
// under the grid, which says where the selected Grid shape lies.

import { SHAPES } from "../../../../shared/research/tables";
import type { Game, Point, ReadTextRequest } from "../../../game/game";
import { boldText, titleText } from "../../_shared/game-text";

/** Switches between the shapes mode and the plain one, unless a Grid square is
 *  selected (game code). */
export const ADJUST_SHAPES: Point = { x: 100, y: 450 };

/** The lines are centred on x 371. */
const LINE = { x: 200, width: 345 };
/** The game draws them at 60%, so over the panel they are V 160 and more. */
const GRAY_FILL_V = 150;

const PLACE_LINE: ReadTextRequest = {
  ...titleText({ ...LINE, y: 441 }),
  fillV: GRAY_FILL_V,
};
const NONE_LINE: ReadTextRequest = titleText({ ...LINE, y: 443 });
const NAME_LINE: ReadTextRequest = boldText({ ...LINE, y: 425 });

/** "Located at (416,145) with a 0° rotation". The brackets, the comma and the
 *  degree sign have no glyph: a digit that does not read would be one mark too
 *  many. */
const PLACE = /^Locatedat\?(\d{1,3})\?(\d{1,3})\?witha(\d{1,3})\?rotation$/;
const NONE = /^Dragshapesaroundtoboost/;

export type ShapePanel =
  /** The shapes mode with no Grid shape selected yet. */
  | { kind: "none"; frame: string | undefined }
  | {
      kind: "selected";
      /** By its name; null when that does not read. */
      shape: number | null;
      x: number;
      y: number;
      /** 0 to 359. */
      angle: number;
      /** The Frame it was read on, by its pixels. */
      frame: string | undefined;
    };

const NAMES = SHAPES.map(({ name }) =>
  name.toUpperCase().replaceAll(" ", "").replaceAll("O", "0")
);

/** The one Grid shape whose name fits the letters that read; null when none or
 *  several do. Some letters have no glyph, and an O reads as a 0. */
export const shapeNamed = (text: string): number | null => {
  const read = [...text].filter((letter) => letter !== "?").length;
  const fits = NAMES.flatMap((name, shape) =>
    name.length === text.length &&
    2 * read >= name.length &&
    [...text].every((letter, i) => letter === "?" || letter === name[i])
      ? [shape]
      : []
  );
  return fits.length === 1 ? fits[0]! : null;
};

/** What the panel says; null when the shapes mode is not on, or it does not
 *  read. */
export const readShapePanel = async (
  game: Pick<Game, "readText">
): Promise<ShapePanel | null> => {
  const { text, frame } = await game.readText(PLACE_LINE);
  const place = PLACE.exec(text);
  if (place) {
    const [x, y, angle] = place.slice(1).map(Number) as [
      number,
      number,
      number,
    ];
    const name = await game.readText(NAME_LINE);
    return {
      kind: "selected",
      shape: shapeNamed(name.text),
      x,
      y,
      angle,
      frame,
    };
  }
  const none = await game.readText(NONE_LINE);
  return NONE.test(none.text) ? { kind: "none", frame: none.frame } : null;
};
