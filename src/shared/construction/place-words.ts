// The words for a place of `CogO`, for the page and the Script's log.
import { SPARE_PAGE, sparePage } from "./cog-drags";
import { makerAt } from "./cog-moves";
import { COG_MAKERS } from "./makers";
import { BOARD_PLACES, COLUMNS, SIDE_FROM, SPARE_FROM } from "./rules";

export const makerName = (maker: number): string => {
  const { name } = COG_MAKERS[maker]!;
  return `${name[0]!.toUpperCase()}${name.slice(1)}`;
};

/** Where a place of `CogO` is: on the Cog board, at a maker, on a Spare place
 *  or in a Side column. */
export const placeText = (place: number): string => {
  if (place < BOARD_PLACES) {
    return `row ${Math.floor(place / COLUMNS) + 1}, column ${(place % COLUMNS) + 1}`;
  }
  if (place < SPARE_FROM) {
    return `${makerName(makerAt(place))} maker, place ${((place - BOARD_PLACES) % 3) + 1}`;
  }
  const page = sparePage(place);
  if (page !== null) {
    return `page ${page + 1}, place ${((place - SPARE_FROM) % SPARE_PAGE) + 1}`;
  }
  const k = place - SIDE_FROM;
  return `${k < 12 ? "left" : "right"} Side column, place ${(k % 12) + 1}`;
};
