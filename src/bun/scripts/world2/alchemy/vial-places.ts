// Where each Vial stands on its shelf, and how the shelf moves (#704). All of
// it is game code.

import type { Point } from "../../../game/game";
import { TITLE_BAR } from "./alchemy-screen";

/** The top left corner of each Vial's picture in the game's own points, by its
 *  place in `VIALS`. The game's list `AlchemyCoords[4]`, with the places that it
 *  keeps for more. */
const PLACES: readonly (readonly [x: number, y: number])[] = [
  [24, 146],
  [69, 283],
  [139, 188],
  [195, 75],
  [255, 274],
  [282, 147],
  [385, 187],
  [416, 77],
  [478, 277],
  [499, 145],
  [599, 190],
  [634, 74],
  [676, 284],
  [739, 107],
  [801, 205],
  [859, 92],
  [905, 282],
  [965, 185],
  [1029, 73],
  [1027, 285],
  [1107, 186],
  [1150, 74],
  [1205, 284],
  [1242, 156],
  [1329, 227],
  [1370, 83],
  [1424, 278],
  [1447, 171],
  [1552, 90],
  [1563, 200],
  [1632, 298],
  [1672, 74],
  [1719, 200],
  [1792, 82],
  [1824, 287],
  [1859, 182],
  [1934, 74],
  [1977, 198],
  [2057, 92],
  [2023, 293],
  [2121, 188],
  [2215, 75],
  [2220, 270],
  [2262, 164],
  [2363, 74],
  [2367, 202],
  [2474, 149],
  [2455, 290],
  [2583, 85],
  [2602, 233],
  [2710, 115],
  [2730, 240],
  [2817, 147],
  [2920, 187],
  [2951, 77],
  [3013, 277],
  [3034, 145],
  [3134, 190],
  [3179, 74],
  [3221, 291],
  [3250, 153],
  [3330, 224],
  [3361, 101],
  [3411, 285],
  [3500, 100],
  [3516, 201],
  [3600, 75],
  [3615, 272],
  [3676, 155],
  [3725, 242],
  [3792, 82],
  [3824, 287],
  [3859, 182],
  [3934, 74],
  [3977, 198],
  [4057, 92],
  [4121, 188],
  [4215, 75],
  [4220, 270],
  [4262, 164],
  [4363, 74],
  [4367, 202],
  [4474, 149],
  [4455, 290],
  [4562, 243],
  [4602, 73],
  [4646, 157],
  [4662, 174],
  [4692, 74],
  [4762, 214],
];

/** From the corner to where a click is measured from: the Vial nearest to the
 *  click opens, when it is less than 53 away. */
const MIDDLE = 52;

/** The bar under the shelf. While it is pressed the shelf stands where the
 *  mouse is along it. */
const BAR = { from: 6, width: 750, y: 442 + TITLE_BAR } as const;
const SHELF_SHOWS = 755;
const LAST_X = PLACES.at(-1)![0];

/** How far the shelf is moved with the bar pressed at this column. */
export const shelfOffset = (x: number): number =>
  Math.round(
    Math.max(
      SHELF_SHOWS - LAST_X,
      Math.min(
        0,
        11 -
          Math.max(0, Math.min((x - BAR.from) / BAR.width, 1.05)) *
            (LAST_X - SHELF_SHOWS)
      )
    )
  );

/** Where a Vial is clicked with the shelf moved so far. */
export const vialPoint = (vial: number, offset: number): Point => {
  const [x, y] = PLACES[vial]!;
  return { x: x + MIDDLE + offset, y: y + MIDDLE + TITLE_BAR };
};

/** Where the bar is pressed for a Vial, and where that Vial stands then. */
export const wayToVial = (vial: number): { bar: Point; vial: Point } => {
  const wanted = SHELF_SHOWS / 2 - MIDDLE - PLACES[vial]![0];
  const share = (11 - wanted) / (LAST_X - SHELF_SHOWS);
  const x =
    BAR.from + Math.round(BAR.width * Math.max(0, Math.min(share, 1)));
  return { bar: { x, y: BAR.y }, vial: vialPoint(vial, shelfOffset(x)) };
};
