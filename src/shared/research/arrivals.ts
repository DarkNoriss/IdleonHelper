/**
 * Where an Observation's sparkles are on the Frame once the character has
 * arrived on their map. Where it arrives depends on the map it came from, and
 * the camera follows it. Worked out from the game's own maps (#394); live so
 * far: Observations 26, 27 and 28.
 * @see docs/game-data/research.md
 */
import type { Point } from "./tables";

export type Arrival = {
  /** The map it came from; null for any map that is no neighbour. */
  from: number | null;
  /** The middle of the sparkles on the Frame. */
  at: Point;
  /** A click that walks the character until they are in view at `at`. */
  walk?: Point;
};

export type Arrivals = {
  /** The arrivals with the sparkles, and their panel, in view. */
  inView: readonly Arrival[];
  /** The neighbours it must not come from: they are out of view then. */
  hiddenFrom: readonly number[];
};

type From = readonly [from: number | null, x: number, y: number];

const seen = (
  arrivals: readonly From[],
  hiddenFrom: readonly number[] = []
): Arrivals => ({
  inView: arrivals.map(([from, x, y]) => ({ from, at: { x, y } })),
  hiddenFrom,
});

const ANY = null;

/**
 * Left to the player. 13 and 17 are on maps without a point on the world map;
 * the panel of 33 opens behind the top of the Game window, so its number
 * cannot be read.
 */
export const LEFT_TO_THE_PLAYER: ReadonlyMap<number, "portal" | "panel"> =
  new Map([
    [13, "portal"],
    [17, "portal"],
    [33, "panel"],
  ]);

/** By Observation number, all but those left to the player. */
export const ARRIVALS: ReadonlyMap<number, Arrivals> = new Map([
  [0, seen([[2, 553, 208]], [16, 17])],
  [
    1,
    seen(
      [
        [ANY, 694, 343],
        [250, 694, 343],
      ],
      [301, 350]
    ),
  ],
  [
    2,
    seen([
      [ANY, 370, 374],
      [52, 370, 374],
      [50, 658, 374],
    ]),
  ],
  [3, seen([[19, 597, 254]])],
  [
    4,
    {
      // Never in view on arrival: down the rope to the floor below. Not
      // walked in the game yet.
      inView: [{ from: ANY, at: { x: 867, y: 403 }, walk: { x: 636, y: 400 } }],
      hiddenFrom: [300, 302],
    },
  ],
  [
    5,
    seen(
      [
        [ANY, 551, 305],
        [26, 551, 369],
        [29, 251, 305],
      ],
      [28]
    ),
  ],
  [6, seen([[24, 46, 404]])],
  [
    7,
    seen([
      [ANY, 195, 454],
      [58, 195, 230],
      [60, 611, 490],
    ]),
  ],
  [8, seen([[301, 845, 277]])],
  [9, seen([[ANY, 585, 447]])],
  [
    10,
    seen(
      [
        [ANY, 298, 209],
        [305, 298, 193],
      ],
      [303]
    ),
  ],
  [11, seen([[304, 278, 401]])],
  [12, seen([[155, 450, 231]])],
  [14, seen([[306, 155, 377]])],
  [
    15,
    seen([
      [ANY, 440, 201],
      [55, 206, 201],
    ]),
  ],
  [16, seen([[307, 769, 388]])],
  // From elsewhere the sparkles are at the top and the panel is cut off.
  [18, seen([[308, 316, 205]])],
  // Teleporting in, the panel's right end is close to the Frame's edge.
  [19, seen([[ANY, 861, 232]], [64])],
  [
    20,
    seen([
      [ANY, 696, 191],
      [100, 696, 191],
    ]),
  ],
  [
    21,
    seen([
      [63, 169, 138],
      [69, 222, 285],
    ]),
  ],
  [
    22,
    seen([
      [ANY, 92, 207],
      [156, 92, 166],
      [158, 476, 281],
    ]),
  ],
  [23, seen([[ANY, 327, 245]], [13, 31])],
  [
    24,
    seen(
      [
        [ANY, 729, 377],
        [32, 729, 390],
      ],
      [11]
    ),
  ],
  [25, seen([[160, 753, 299]])],
  [
    26,
    seen(
      [
        [ANY, 798, 261],
        [310, 798, 187],
      ],
      [312]
    ),
  ],
  [
    27,
    seen([
      [ANY, 453, 243],
      [162, 453, 442],
      [165, 453, 216],
    ]),
  ],
  [28, seen([[305, 604, 307]])],
  [
    29,
    seen([
      [14, 222, 398],
      [19, 271, 398],
    ]),
  ],
  [30, seen([[308, 40, 248]])],
  [
    31,
    seen(
      [
        [ANY, 180, 227],
        [57, 180, 241],
        [73, 500, 254],
      ],
      [52]
    ),
  ],
  [
    32,
    seen(
      [
        [ANY, 749, 374],
        [109, 749, 374],
      ],
      [111]
    ),
  ],
  [
    34,
    seen([
      [ANY, 500, 473],
      [311, 162, 323],
    ]),
  ],
  [
    35,
    seen(
      [
        [ANY, 439, 390],
        [315, 439, 317],
      ],
      [317]
    ),
  ],
  [36, seen([[ANY, 439, 313]], [10, 12])],
  [37, seen([[ANY, 496, 292]])],
  [
    38,
    seen(
      [
        [ANY, 843, 489],
        [9, 843, 418],
      ],
      [8]
    ),
  ],
  [39, seen([[24, 223, 373]])],
  [
    40,
    seen([
      [ANY, 259, 305],
      [156, 643, 296],
      [158, 643, 320],
    ]),
  ],
  [41, seen([[317, 784, 189]])],
  [42, seen([[ANY, 763, 306]])],
]);
