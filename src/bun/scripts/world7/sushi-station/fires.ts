// The Fires under the Sushi Station grid (#209, #237): read from the flame's
// colour, set by clicks that cycle each Fire through the owned types, each
// click confirmed on screen.

import { COLUMNS } from "@/shared/sushi/board";
import { FIRE, fireName, nextFire } from "@/shared/sushi/optimizer";
import type {
  Game,
  Hsv,
  Point,
  ReadSlotsRequest,
  SlotsRead,
} from "../../../game/game";
import { TIER_LABEL } from "./board-reader";
import type { StationLog } from "./station";
import { SUSHI_CLICK_OPTIONS, SUSHI_GRID } from "./sushi-station-constants";

/** The Fire under column `c` (#209): `(49 + 47c, 465)`; a click there cycles it. */
export const FIRE_Y = 465;
export const firePoint = (column: number): Point => ({
  x: SUSHI_GRID.FIRST_POSITION.x + column * SUSHI_GRID.X_STEP,
  y: FIRE_Y,
});

/**
 * Pixels sampled on each flame: a 5 x 6 grid over its body. The flame is
 * drawn in a few shades; only the bright, saturated ones vote.
 */
const FLAME_OFFSETS: readonly Point[] = [-12, -9, -6, -3, 0, 3].flatMap((y) =>
  [-6, -3, 0, 3, 6].map((x) => ({ x, y }))
);

/** One readSlots over the flames of `columns`: only each point's HSV is used. */
export const fireRequest = (
  columns: readonly number[] = Array.from({ length: COLUMNS }, (_, c) => c)
): ReadSlotsRequest => ({
  positions: columns.flatMap((column) => {
    const at = firePoint(column);
    return FLAME_OFFSETS.map((o) => ({ x: at.x + o.x, y: at.y + o.y }));
  }),
  label: TIER_LABEL,
  sample: { x: 0, y: 0 },
  region: { width: 1, height: 1, brightV: 255 },
});

/**
 * The Fire type one flame pixel shows (OpenCV HSV, H 0-179), null when it is
 * too dark or grey to tell. Measured on the #208 and #209 Frames: green H 74,
 * blue H 99-106, pink H 169, orange H 14-21. Purple (Potassium) measured
 * H 134 live (#244).
 */
export const fireOfHsv = (hsv: Hsv): number | null => {
  if (hsv.s < 150 || hsv.v < 150) {
    return null;
  }
  const h = hsv.h;
  if (h <= 30) {
    return FIRE.charcoal;
  }
  if (h >= 55 && h <= 90) {
    return FIRE.barium;
  }
  if (h >= 95 && h <= 128) {
    return FIRE.copper;
  }
  if (h >= 155) {
    return FIRE.lithium;
  }
  if (h >= 130 && h < 155) {
    return FIRE.potassium;
  }
  return null;
};

/** Each column's Fire by a majority of its flame's pixels; `-1` with no vote or a tie (no Fire seen). */
export const firesOf = (read: SlotsRead, columns: number): number[] =>
  Array.from({ length: columns }, (_, column) => {
    const votes = new Map<number, number>();
    for (let i = 0; i < FLAME_OFFSETS.length; i++) {
      const slot = read.slots[column * FLAME_OFFSETS.length + i];
      const type = slot === undefined ? null : fireOfHsv(slot.hsv);
      if (type !== null) {
        votes.set(type, (votes.get(type) ?? 0) + 1);
      }
    }
    const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    const [first, second] = ranked;
    if (
      first === undefined ||
      (second !== undefined && second[1] === first[1])
    ) {
      return FIRE.none;
    }
    return first[0];
  });

/**
 * Reads of a Fire after its click before the click counts as not shown, and
 * the wait between them. Live (#244), the flame changes 150-250 ms after the
 * click: one read at about 190 ms still saw the old Fire, so Auto stopped a
 * pink-to-purple path at its first step and counted the fuel from the wrong
 * Fires.
 */
export const FIRE_SETTLE_READS = 8;
export const FIRE_POLL_MS = 100;

/**
 * The daily gift banner (#244 live pass 2): "Your daily gift is ready!
 * CLAIM" under the Fires of columns 1-5 while a gift waits. Its CLAIM
 * button takes clicks well above where it is drawn: a click on column 4's
 * Fire opened the gift panel over the station, and the Cycle went on
 * clicking and dragging there. Two points on the button's orange and two on
 * the banner's pink around it tell it is there (live H 17-23, H 157-162).
 */
const GIFT_BANNER_POINTS: readonly {
  at: Point;
  h: readonly [number, number];
  s: readonly [number, number];
}[] = [
  { at: { x: 189, y: 488 }, h: [10, 30], s: [130, 220] },
  { at: { x: 213, y: 501 }, h: [10, 30], s: [130, 220] },
  { at: { x: 180, y: 490 }, h: [150, 170], s: [80, 140] },
  { at: { x: 234, y: 494 }, h: [150, 170], s: [80, 140] },
];
const GIFT_BANNER_MIN_V = 120;

/**
 * The Fires a click opens the gift panel from while the banner shows: column
 * 4's (x 190) did live; column 5's (x 237) is as near the CLAIM button's
 * right edge as column 4's is to its left, so it is left alone too.
 */
export const GIFT_CLAIM_COLUMNS: readonly number[] = [3, 4];

/** The read of all 15 Fires, then the daily gift banner's points. */
export const firesReadRequest = (): ReadSlotsRequest => {
  const fires = fireRequest();
  return {
    ...fires,
    positions: [...fires.positions, ...GIFT_BANNER_POINTS.map((p) => p.at)],
  };
};

/** Whether the banner's points of a `firesReadRequest` read show it. */
export const giftBannerOf = (read: SlotsRead): boolean => {
  const first = COLUMNS * FLAME_OFFSETS.length;
  return GIFT_BANNER_POINTS.every((p, i) => {
    const hsv = read.slots[first + i]?.hsv;
    return (
      hsv !== undefined &&
      hsv.h >= p.h[0] &&
      hsv.h <= p.h[1] &&
      hsv.s >= p.s[0] &&
      hsv.s <= p.s[1] &&
      hsv.v >= GIFT_BANNER_MIN_V
    );
  });
};

/**
 * The 15 Fires as the screen shows them (`-1` where no Fire is seen), and
 * whether the daily gift banner shows under them.
 */
export const readFires = async (
  game: Game
): Promise<{ fires: number[]; giftBanner: boolean }> => {
  const read = await game.readSlots(firesReadRequest());
  return { fires: firesOf(read, COLUMNS), giftBanner: giftBannerOf(read) };
};

export { fireName };

/**
 * Turns each Fire from `current` to `target` (both as the screen shows
 * them) by clicks, one at a time: after each click the column is read again
 * and must show the next owned type. A column that does not is left there
 * with one warn line; one that shows no Fire at all stops the clicks, since
 * something covers the station. The `covered` columns are not clicked.
 * Returns the Fires as last seen.
 */
export const setFires = async (
  game: Game,
  current: readonly number[],
  target: readonly number[],
  owned: readonly number[],
  log: StationLog,
  covered: readonly number[] = []
): Promise<number[]> => {
  const seen = [...current];
  const needs = (column: number): boolean => {
    const want = target[column] ?? FIRE.none;
    return !(
      seen[column] === FIRE.none ||
      want === FIRE.none ||
      seen[column] === want ||
      !owned.includes(seen[column]!) ||
      !owned.includes(want)
    );
  };
  const left = covered.filter(needs);
  if (left.length > 0) {
    log(
      "warn",
      `Fire${left.length === 1 ? "" : "s"} under column${left.length === 1 ? "" : "s"} ${left.map((c) => c + 1).join(", ")} left as ${left.length === 1 ? "it is" : "they are"} — the daily gift banner's CLAIM button covers ${left.length === 1 ? "it" : "them"}: a click there opens the gift panel; claim the gift to free ${left.length === 1 ? "it" : "them"}`
    );
  }
  for (let column = 0; column < COLUMNS; column++) {
    const want = target[column] ?? FIRE.none;
    if (!needs(column) || covered.includes(column)) {
      continue;
    }
    while (seen[column] !== want) {
      const expected = nextFire(seen[column]!, owned);
      await game.click(firePoint(column), SUSHI_CLICK_OPTIONS);
      const readColumn = async (): Promise<number> =>
        firesOf(await game.readSlots(fireRequest([column])), 1)[0]!;
      let shown = await readColumn();
      for (
        let reads = 1;
        shown !== expected && reads < FIRE_SETTLE_READS;
        reads++
      ) {
        await Bun.sleep(FIRE_POLL_MS);
        shown = await readColumn();
      }
      if (shown === FIRE.none) {
        log(
          "warn",
          `Fire under column ${column + 1} showed no Fire after a click, expected ${fireName(expected)} — something covers the station: no more Fire clicks`
        );
        seen[column] = shown;
        return seen;
      }
      if (shown !== expected) {
        log(
          "warn",
          `Fire under column ${column + 1} showed ${fireName(shown!)} after a click, expected ${fireName(expected)} — left as it is`
        );
        seen[column] = shown!;
        break;
      }
      seen[column] = shown;
    }
  }
  return seen;
};
