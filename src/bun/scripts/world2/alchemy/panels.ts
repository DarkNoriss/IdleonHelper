// The panels of cauldrons, liquids, Vials and the liquid shop as a Script sees
// them (#654, #698), read from fixed pixels of a Frame (ADR 0064). As in
// `alchemy-screen.ts`, null is "cannot tell": nothing may be clicked on it.
//
// A panel is known by its title, which only one has. What the Frames of #654
// do not show is marked "game code": its place, picture and font come from the
// game's own code and files, and nobody has seen it read in the game.

import type { LiquidUpgrade } from "../../../../shared/alchemy/liquid-jobs";
import type { Game, Hsv, Point } from "../../../game/game";
import {
  by,
  type ButtonLook,
  buttonLook,
  type Eyes,
  isNear,
  isPanelGrey,
  type Price,
  readAt,
  readPricesAt,
  TITLE_BAR,
} from "./alchemy-screen";
import {
  readCountText,
  readHeldText,
  readLevelText,
  readNumberAfter,
} from "./alchemy-text";
import { MAX_LEVEL, PERCENT_OFF, SHELF_ARROWS, TITLES } from "./panel-marks";

// ── Which panel is open ─────────────────────────────────────────────────────

const TITLE = { width: 300, height: 20, brightV: 200 } as const;

/** The one of these places whose title is there; null when none or two are. */
const readTitle = async (
  game: Pick<Game, "readSlots">,
  corners: readonly Point[],
  titles: readonly number[]
): Promise<number | null> => {
  const reads = await readAt(
    game,
    corners.map((corner) => by(corner, 171, 22)),
    TITLE
  );
  const open = reads.flatMap(({ mask }, i) => (mask === titles[i] ? [i] : []));
  return open.length === 1 ? open[0]! : null;
};

// ── Cauldrons and liquids ───────────────────────────────────────────────────

/** The top left corner of the panel of each cauldron, in the game's order. The
 *  Frames show the first one only, the others are game code. */
export const CAULDRON_PANELS: readonly Point[] = [288, 23, 207, 391].map(
  (x) => ({ x, y: 251 })
);
/** Of each liquid. Again the first one only is seen. */
export const LIQUID_PANELS: readonly Point[] = [149, 325, 52, 228].map((x) => ({
  x,
  y: 251,
}));

export const BOOSTS = ["speed", "luck", "cost", "extra"] as const;
export type Boost = (typeof BOOSTS)[number];

/** Where the box of a Boost, of Cap or of Rate stands, from the corner. */
const boxOf = (index: number) => ({
  dx: 23 + 113 * (index % 2),
  dy: 113 + 43 * Math.floor(index / 2),
});
/** On the edge of a box: grey, and in the colour of the panel when picked. */
const isBoxPicked = (hsv: Hsv): boolean | null =>
  isPanelGrey(hsv) ? false : hsv.s > 35 && hsv.v > 190 ? true : null;

/** "none" when no box is picked. */
const pickedOf = <T extends string>(
  names: readonly T[],
  boxes: (boolean | null)[]
): T | "none" | null => {
  const picked = names.filter((_, i) => boxes[i]);
  return boxes.includes(null) || picked.length > 1
    ? null
    : (picked[0] ?? "none");
};

/** Of BREW and DECANT, whose colour is the one of the panel. */
const POUR = { dx: 262, dy: 183 } as const;
const pourLook = ({ s, v }: Hsv): ButtonLook | null =>
  s > 60 && v > 200 ? "payable" : s < 10 && v > 130 && v < 235 ? "short" : null;

const LEVEL_WORDS = {
  speed: 71,
  luck: 62,
  cost: 63,
  extra: 72,
  cap: 52,
  rate: 62,
} as const;

/** The green letters are darker than those of the other cauldrons in places,
 *  and a picked box is up to V 170 bright. */
const LEVEL_FILL_V = 185;

/** The level in a box, "SPEED~12". */
const readBoxLevel = (
  game: Pick<Game, "readText">,
  corner: Point,
  index: number,
  name: keyof typeof LEVEL_WORDS
): Promise<number | null> => {
  const { dx, dy } = boxOf(index);
  return readNumberAfter(game, {
    centre: corner.x + dx + 51,
    y: corner.y + dy + 4,
    words: LEVEL_WORDS[name],
    reach: 48,
    fillV: LEVEL_FILL_V,
  });
};

export type CauldronPanel = {
  /** Its place in the game's order. */
  cauldron: number;
  /** What BREW makes. */
  side: "bubble" | "boost" | null;
  /** With "boost" only. BREW does nothing with "none". Game code. */
  boost: Boost | "none" | null;
  /** The level of each Boost, with "boost" only. Game code. */
  levels: Readonly<Record<Boost, number | null>> | null;
  /** The game draws BREW grey also when no Boost is picked. "payable" is game
   *  code. */
  brew: ButtonLook | null;
};

/** On the "B" of "Bubble" and of "Boost": white, and darker on the side that
 *  is not picked. */
const SIDES = [
  { dx: 252, dy: 139 },
  { dx: 299, dy: 139 },
] as const;
const isSideLit = ({ s, v }: Hsv): boolean | null =>
  s > 20 ? null : v > 250 ? true : isNear(v, 153) ? false : null;

/** The open panel of a cauldron, null when none shows. */
export const readCauldronPanel = async (
  game: Eyes
): Promise<CauldronPanel | null> => {
  const cauldron = await readTitle(game, CAULDRON_PANELS, TITLES.cauldrons);
  if (cauldron === null) {
    return null;
  }
  const corner = CAULDRON_PANELS[cauldron]!;
  const [brew, bubble, boost, ...boxes] = await readAt(game, [
    by(corner, POUR.dx, POUR.dy),
    ...SIDES.map(({ dx, dy }) => by(corner, dx, dy)),
    ...BOOSTS.map((_, i) => by(corner, boxOf(i).dx + 1, boxOf(i).dy + 20)),
  ]);
  const lit = [bubble!, boost!].map(({ hsv }) => isSideLit(hsv));
  const side =
    lit[0] === true && lit[1] === false
      ? "bubble"
      : lit[0] === false && lit[1] === true
        ? "boost"
        : null;
  const open = { cauldron, side, brew: pourLook(brew!.hsv) } as const;
  if (side !== "boost") {
    return { ...open, boost: null, levels: null };
  }
  const levels: Record<Boost, number | null> = {
    speed: null,
    luck: null,
    cost: null,
    extra: null,
  };
  for (const [i, name] of BOOSTS.entries()) {
    levels[name] = await readBoxLevel(game, corner, i, name);
  }
  return {
    ...open,
    boost: pickedOf(
      BOOSTS,
      boxes.map(({ hsv }) => isBoxPicked(hsv))
    ),
    levels,
  };
};

/** In the middle of "Bubble" and of "Boost". */
export const sidePoint = (cauldron: number, side: "bubble" | "boost"): Point =>
  by(CAULDRON_PANELS[cauldron]!, side === "bubble" ? 266 : 312, 123);
/** In the middle of a Boost's box. A second click on it changes nothing. */
export const boostPoint = (cauldron: number, boost: Boost): Point => {
  const { dx, dy } = boxOf(BOOSTS.indexOf(boost));
  return by(CAULDRON_PANELS[cauldron]!, dx + 51, dy + 20);
};
export const brewPoint = (cauldron: number): Point =>
  by(CAULDRON_PANELS[cauldron]!, 293, 183);

/** The full bars that wait and the size of one, as the open panel prints them.
 *  Game code. */
export const readCauldronBars = async (
  game: Pick<Game, "look" | "readText" | "readTexts">,
  cauldron: number
): Promise<{ bars: number; bar: string } | null> => {
  const { x, y } = CAULDRON_PANELS[cauldron]!;
  const bars = await readCountText(game, { centre: x + 30, y: y + 58 });
  const held = await readHeldText(game, { centre: x + 172, y: y + 59 });
  return bars === null || held === null ? null : { bars, bar: held.cap };
};

/** What is stored in a Boost and what its next level takes, below the highest
 *  level. Game code. */
export const readBoostProgress = (
  game: Pick<Game, "readText" | "readTexts">,
  cauldron: number,
  boost: Boost
): Promise<{ have: string; cap: string } | null> => {
  const { dx, dy } = boxOf(BOOSTS.indexOf(boost));
  const { x, y } = CAULDRON_PANELS[cauldron]!;
  return readHeldText(game, {
    centre: x + dx + 51,
    y: y + dy + 20,
    reach: 52,
  });
};

export type LiquidPanel = {
  /** 0 to 3, the place in the Save. */
  liquid: number;
  /** What DECANT raises. "cap" and "rate" are game code. */
  picked: "cap" | "rate" | "none" | null;
  cap: number | null;
  rate: number | null;
  /** Grey with nothing picked, too. "payable" is game code. */
  decant: ButtonLook | null;
};

const LIQUID_BOXES = ["cap", "rate"] as const;

/** The open panel of a liquid, null when none shows. */
export const readLiquidPanel = async (
  game: Eyes
): Promise<LiquidPanel | null> => {
  const liquid = await readTitle(game, LIQUID_PANELS, TITLES.liquids);
  if (liquid === null) {
    return null;
  }
  const corner = LIQUID_PANELS[liquid]!;
  // The lower two of the four boxes that a cauldron has.
  const [decant, ...boxes] = await readAt(game, [
    by(corner, POUR.dx, POUR.dy),
    ...LIQUID_BOXES.map((_, i) =>
      by(corner, boxOf(i + 2).dx + 1, boxOf(i + 2).dy + 20)
    ),
  ]);
  return {
    liquid,
    picked: pickedOf(
      LIQUID_BOXES,
      boxes.map(({ hsv }) => isBoxPicked(hsv))
    ),
    cap: await readBoxLevel(game, corner, 2, "cap"),
    rate: await readBoxLevel(game, corner, 3, "rate"),
    decant: pourLook(decant!.hsv),
  };
};

/** In the middle of CAP and of RATE. A second click on what is picked drops
 *  it. */
export const liquidBoxPoint = (
  liquid: number,
  upgrade: LiquidUpgrade
): Point => {
  const { dx, dy } = boxOf(2 + LIQUID_BOXES.indexOf(upgrade));
  return by(LIQUID_PANELS[liquid]!, dx + 51, dy + 20);
};
export const decantPoint = (liquid: number): Point =>
  by(LIQUID_PANELS[liquid]!, 293, 183);

/** What the open panel of a liquid says is held, and the cap. Game code. */
export const readLiquidHeld = (
  game: Pick<Game, "readText" | "readTexts">,
  liquid: number
): Promise<{ have: string; cap: string } | null> => {
  const corner = LIQUID_PANELS[liquid]!;
  return readHeldText(game, { centre: corner.x + 172, y: corner.y + 59 });
};

// ── Vials ───────────────────────────────────────────────────────────────────

/** "UPGRADE" is white on the button, green or grey. Its middle from the corner
 *  of the panel. */
const UPGRADE_WORD = {
  image: "ui/map/world-2/alchemy/upgrade_word",
  // Where the word can stand: the button of the Particle part is above it.
  region: { x: 300, y: 278, width: 490, height: 150 },
  matcher: {
    kind: "hsv",
    lower: { h: 0, s: 0, v: 236 },
    upper: { h: 180, s: 20, v: 255 },
  },
} as const;
const WORD_AT = { dx: 291, dy: 176 } as const;

const MAX_PIECE = { width: 52, height: 12, brightV: 200 } as const;
/** Where the two costs start: the item, then the liquid. */
const COSTS = [47, 165] as const;

export type VialPanel = {
  /** Its place in `VIALS`. */
  vial: number;
  corner: Point;
  level: number | null;
  /** The item, then the liquid. "max level" is what the game prints there from
   *  level 13 on. A price is game code: every Vial seen was at 13. */
  prices: (Price | "max level" | null)[];
  /** "payable" is game code. */
  upgrade: ButtonLook | null;
};

/** In the middle of UPGRADE. */
export const vialUpgradePoint = (corner: Point): Point => by(corner, 294, 182);

/**
 * The open panel of a Vial, null when none shows. The Vials move sideways and
 * the panel stands beside the one that was clicked, so it is looked for, and
 * only its title says whose it is.
 */
export const readVialPanel = async (
  game: Eyes & Pick<Game, "look">
): Promise<VialPanel | null> => {
  const corners = (await game.look(UPGRADE_WORD)).map(({ point }) =>
    by(point, -WORD_AT.dx, -WORD_AT.dy)
  );
  const reads =
    corners.length > 0
      ? await readAt(
          game,
          corners.map((corner) => by(corner, 171, 22)),
          TITLE
        )
      : [];
  const open = reads.flatMap(({ mask }, i) => {
    const vial = mask ? TITLES.vials.indexOf(mask) : -1;
    return vial === -1 ? [] : [{ vial, corner: corners[i]! }];
  });
  if (open.length !== 1) {
    return null;
  }
  const { vial, corner } = open[0]!;
  const [upgrade] = await readAt(game, [by(corner, 262, 170)]);
  const highest = await readAt(
    game,
    COSTS.map((dx) => by(corner, dx + 28, 158)),
    MAX_PIECE
  );
  const prices = await readCosts(game, corner);
  return {
    vial,
    corner,
    level: await readLevelText(game, {
      centre: corner.x + 292,
      y: corner.y + 132,
    }),
    prices: prices.map((price, i) =>
      highest[i]!.mask === MAX_LEVEL ? "max level" : price
    ),
    upgrade: buttonLook(upgrade!.hsv),
  };
};

const readCosts = (game: Eyes, corner: Point): Promise<(Price | null)[]> =>
  readPricesAt(
    game,
    COSTS.map((dx, i) => ({
      point: by(corner, dx, 152),
      // The picture of the second one.
      othersFrom: i === 0 ? corner.x + 134 : undefined,
    })),
    isPanelGrey
  );

// ── The liquid shop ─────────────────────────────────────────────────────────

/** Of the shop's ten times "n% off!", the piece after "Next upgrade is ". */
const PERCENT = { x: 685, y: 190 } as const;
const PERCENT_PIECE = { width: 44, height: 12, brightV: 200 } as const;
/** The Bargain Tag is the second item of shelf 2. */
export const BARGAIN_TAG_PANEL: Point = { x: 448, y: 70 + TITLE_BAR };

/** The Bargain Tag on shelf 2. A second click there closes its panel. */
export const BARGAIN_TAG: Point = { x: 401, y: 151 };
/** In the middle of PURCHASE on that panel. */
export const PURCHASE: Point = { x: 742, y: 284 };
/** To shelf 2. The Bargain Tag's panel covers it, and that one is on shelf 2. */
export const SHELF_ON: Point = { x: 567, y: 247 };

const ARROW_LEFT: Point = { x: 224, y: 243 };
const ARROW_RIGHT: Point = { x: 561, y: 243 };
const ARROW_PIECE = { width: 12, height: 8 } as const;
const ARROW_LIT_V = 200;
const ARROW_DARK_V = 90;

/**
 * The shelf that shows, 1 or 2. The game draws an arrow at each side, and an
 * open panel covers one of them at most: the other one tells.
 */
export const readShelf = async (
  game: Pick<Game, "readSlots">
): Promise<1 | 2 | null> => {
  const arrows = [ARROW_LEFT, ARROW_RIGHT];
  const lit = await readAt(game, arrows, {
    ...ARROW_PIECE,
    brightV: ARROW_LIT_V,
  });
  const dark = await readAt(game, arrows, {
    ...ARROW_PIECE,
    brightV: ARROW_DARK_V,
  });
  // On shelf 1 the left arrow is dark and the right one lit.
  const shelves = [
    dark[0]!.mask === SHELF_ARROWS.left[0] ? 0 : null,
    lit[0]!.mask === SHELF_ARROWS.left[1] ? 1 : null,
    lit[1]!.mask === SHELF_ARROWS.right[0] ? 0 : null,
    dark[1]!.mask === SHELF_ARROWS.right[1] ? 1 : null,
  ].filter((index) => index !== null);
  const [shelf] = shelves;
  return shelf === undefined || shelves.some((other) => other !== shelf)
    ? null
    : shelf === 0
      ? 1
      : 2;
};

export type BargainTagPanel = {
  /** What the next normal upgrade costs less now, as the shop says it. */
  percentOff: number | null;
  /** Two liquids. */
  prices: (Price | null)[];
  /** "no room": what is bought has no place to go. It and "short" are game
   *  code. */
  purchase: ButtonLook | "no room" | null;
};

const isNoRoom = ({ h, s, v }: Hsv): boolean =>
  (h < 5 || h > 175) && s > 100 && v > 230;

/** The Bargain Tag's panel, null when it does not show. */
export const readBargainTag = async (
  game: Eyes
): Promise<BargainTagPanel | null> => {
  const corner = BARGAIN_TAG_PANEL;
  if ((await readTitle(game, [corner], [TITLES.bargainTag])) === null) {
    return null;
  }
  const [percent] = await readAt(game, [PERCENT], PERCENT_PIECE);
  const [purchase] = await readAt(game, [by(corner, 258, 175)]);
  return {
    percentOff:
      PERCENT_OFF.find(([, mask]) => mask === percent!.mask)?.[0] ?? null,
    prices: await readCosts(game, corner),
    purchase: isNoRoom(purchase!.hsv) ? "no room" : buttonLook(purchase!.hsv),
  };
};
