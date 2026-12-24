/** Plays drags on paper, by what the game allows (#466): one page of Spare
 *  places shows, and the open shelf covers the Cog board and the Side columns.
 *  It throws at a drag the game would not take. */
import { type CogDrag, sparePage } from "../cog-drags";
import {
  BOARD_PLACES,
  type ConstructionCogs,
  EMPTY,
  SIDE_FROM,
  SPARE_FROM,
} from "../rules";

const zone = (place: number) =>
  place < BOARD_PLACES
    ? "board"
    : place < SPARE_FROM
      ? "maker"
      : place < SIDE_FROM
        ? "spare"
        : "side";

export const playOnPaper = (
  { cogs }: ConstructionCogs,
  from: ArrayLike<number>,
  drags: readonly CogDrag[]
): number[] => {
  const at = Array.from(from);
  const refuse = (drag: CogDrag, why: string): never => {
    throw new Error(`${JSON.stringify(drag)}: ${why}`);
  };
  for (const drag of drags) {
    const ends = [drag.from, drag.to];
    const zones = ends.map(zone);
    if (at[drag.from] !== drag.cog || drag.cog === EMPTY) {
      refuse(drag, "its Cog does not lie there");
    }
    if (at[drag.to] !== drag.other) {
      refuse(drag, "another Cog lies at its end");
    }
    if (
      zones.some(
        (one) =>
          (one === "maker" && !drag.shelfOpen) ||
          ((one === "board" || one === "side") && drag.shelfOpen)
      )
    ) {
      refuse(drag, "the shelf is in the way");
    }
    if (
      ends.some((end) => zone(end) === "spare" && sparePage(end) !== drag.page)
    ) {
      refuse(drag, "its page does not show");
    }
    for (const [id, end] of [
      [drag.cog, zones[1]],
      [drag.other, zones[0]],
    ] as const) {
      const cog = id === EMPTY ? null : cogs[id];
      const wrong =
        cog &&
        ((end === "maker" && cog.kind !== "player") ||
          (end === "side" && !cog.small) ||
          (end === "board" && cog.small));
      if (wrong) {
        refuse(drag, `no ${cog.kind} goes there`);
      }
    }
    at[drag.from] = drag.other;
    at[drag.to] = drag.cog;
  }
  return at;
};
