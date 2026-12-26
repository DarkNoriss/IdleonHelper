// The daily gift bar: "Your daily gift is ready! CLAIM" at the bottom left
// while a gift waits (#244). Its CLAIM takes clicks well above where it is
// drawn: one at (190, 465) opened the gift panel over the Sushi Station, while
// those at (143, 465) and (96, 465) did not.

import type { Game, Point, SlotRead } from "../../game/game";
import { TIER_LABEL } from "../world7/sushi-station/board-reader";

const PARTS: readonly {
  at: Point;
  h: readonly [number, number];
  s: readonly [number, number];
}[] = [
  // The orange of CLAIM, and the pink around it (live H 17-23, H 157-162).
  { at: { x: 189, y: 488 }, h: [10, 30], s: [130, 220] },
  { at: { x: 213, y: 501 }, h: [10, 30], s: [130, 220] },
  { at: { x: 180, y: 490 }, h: [150, 170], s: [80, 140] },
  { at: { x: 234, y: 494 }, h: [150, 170], s: [80, 140] },
];
const MIN_V = 120;

/** Where to read what `isGiftBar` takes. */
export const GIFT_BAR_POINTS: readonly Point[] = PARTS.map(({ at }) => at);

export const isGiftBar = (
  reads: readonly (Pick<SlotRead, "hsv"> | undefined)[]
): boolean =>
  PARTS.every(({ h, s }, i) => {
    const hsv = reads[i]?.hsv;
    return (
      hsv !== undefined &&
      hsv.h >= h[0] &&
      hsv.h <= h[1] &&
      hsv.s >= s[0] &&
      hsv.s <= s[1] &&
      hsv.v >= MIN_V
    );
  });

export const readGiftBar = async (
  game: Pick<Game, "readSlots">
): Promise<boolean> =>
  isGiftBar(
    (
      await game.readSlots({
        positions: [...GIFT_BAR_POINTS],
        label: TIER_LABEL,
        sample: { x: 0, y: 0 },
        region: { width: 2, height: 2, brightV: 255 },
      })
    ).slots
  );

/** Where a click may land on CLAIM. Only (190, 465) is seen to; how far it
 *  reaches is not known, so this is wider. */
const CLAIM_FROM_Y = 430;
const isNearClaim = ({ x, y }: Point, fromY: number): boolean =>
  x > 143 && x < 275 && y >= fromY;

/** A click that was not sent, as it could open the daily gift. */
export class GiftBarInWay extends Error {
  constructor() {
    super(
      "the daily gift bar at the bottom left is in the way, a click there would open the gift. Claim it, then start again"
    );
    this.name = "GiftBarInWay";
  }
}

export type OffGiftBar = {
  /** The same Game, but a click or a drag that could hit the CLAIM of the
   *  daily gift bar throws `GiftBarInWay` in place of being sent. */
  readonly game: Game;
  /** Throws it beforehand, for a job that must not end halfway. */
  readonly keepOff: (points: readonly Point[]) => Promise<void>;
};

/** Made while the bar is in view: an open panel is drawn over it (live
 *  2026-12-24). `fromY` is for a screen with something to click just above. */
export const keepOffGiftBar = async (
  game: Game,
  fromY = CLAIM_FROM_Y
): Promise<OffGiftBar> => {
  let isThere = await readGiftBar(game);
  const keepOff = async (points: readonly Point[]): Promise<void> => {
    if (points.some((point) => isNearClaim(point, fromY))) {
      isThere ||= await readGiftBar(game);
      if (isThere) {
        throw new GiftBarInWay();
      }
    }
  };
  return {
    keepOff,
    game: {
      ...game,
      click: async (point, options) => {
        await keepOff([point]);
        return game.click(point, options);
      },
      drag: async (from, to, ...more) => {
        await keepOff([from, to]);
        return game.drag(from, to, ...more);
      },
    },
  };
};
