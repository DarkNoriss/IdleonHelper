// The Alchemy screen as a Script sees it (#636, #644, #697): its points, and
// its states read from fixed pixels of a Frame (ADR 0064). A read is null when
// it cannot be told: another screen, or something over it. Nothing may be
// clicked on that answer.
//
// The places come from the game's code, and every picture and number drawn
// there matched the Frames to the pixel.

import { type Bubble, bubbleAt } from "../../../../shared/alchemy/bubbles";
import { CAULDRON_ORDER } from "../../../../types/alchemy";
import type {
  Game,
  Hsv,
  Point,
  ReadSlotsRequest,
  SlotRead,
} from "../../../game/game";
import { TIER_LABEL } from "../../world7/sushi-station/board-reader";
import {
  readFragmentsText,
  readLeftText,
  readLevelText,
  readPriceText,
} from "./alchemy-text";
import { BUBBLE_PLACES } from "./bubble-places";

export type Eyes = Pick<Game, "readSlots" | "readText">;

const PER_PAGE = 5;
const DOTS = 8;
/** Of the window's title bar: the game's own y is that much less. */
export const TITLE_BAR = 32;

// ── Points ──────────────────────────────────────────────────────────────────

export const ALCHEMY_TABS = ["brewing", "liquid", "vials", "payToWin"] as const;
export type AlchemyTab = (typeof ALCHEMY_TABS)[number];

/** In the middle of each tab's label. */
export const TAB_CLICKS: Readonly<Record<AlchemyTab, Point>> = {
  brewing: { x: 39, y: 70 },
  liquid: { x: 122, y: 70 },
  vials: { x: 205, y: 70 },
  payToWin: { x: 288, y: 70 },
};
export const EXIT: Point = { x: 741, y: 70 };

/** Of each cauldron, one page on and one back: the game's own places. The one
 *  back is not drawn on page 1, and the one on turns only when the first Bubble
 *  of the next page is found. */
export const PAGE_ARROWS = [49, 233, 417, 601].map((x) => ({
  on: { x, y: 122 },
  back: { x, y: 165 },
})) as readonly { on: Point; back: Point }[];

/** On "Alternate Particle Upgrades": far from every button of a panel. */
export const PARTICLE_CLICK: Point = { x: 644, y: 65 };

const placeInRow = ({ cauldron, indexInCauldron }: Bubble): [number, number] =>
  BUBBLE_PLACES[CAULDRON_ORDER.indexOf(cauldron)]![indexInCauldron]!;

/** The page a Bubble is on, from 1. */
export const pageOf = ({ indexInCauldron }: Bubble): number =>
  Math.floor(indexInCauldron / PER_PAGE) + 1;

/** The middle of a Bubble, on its page. */
export const bubblePoint = (bubble: Bubble): Point => {
  const [x, y] = placeInRow(bubble);
  return { x: x + 17, y: y + 17 + TITLE_BAR };
};

/** From the corner of a Bubble's panel, on the left third of UPGRADE: the game
 *  draws the USE of the prisma fragments left of it, up to 199. */
const UPGRADE = { dx: 266, dy: 182 } as const;

/** By the cauldron. */
const PANEL_X = [194, 378, 62, 246] as const;

const panelY = (bubbleY: number): number =>
  Math.max(70, Math.min(219, bubbleY - 30)) + TITLE_BAR;

/** The top left corner of a Bubble's panel. No two of a page have the same. */
export const panelCorner = (bubble: Bubble): Point => ({
  x: PANEL_X[CAULDRON_ORDER.indexOf(bubble.cauldron)]!,
  y: panelY(placeInRow(bubble)[1]),
});

export const by = ({ x, y }: Point, dx: number, dy: number): Point => ({
  x: x + dx,
  y: y + dy,
});

/** Where to click for a normal upgrade, with this Bubble's panel open. */
export const upgradePoint = (bubble: Bubble): Point =>
  by(panelCorner(bubble), UPGRADE.dx, UPGRADE.dy);

/** In the middle of USE, which makes the open Bubble prismatic for good. */
export const prismaPoint = (bubble: Bubble): Point =>
  by(panelCorner(bubble), 175, 182);

// ── Reading pixels ──────────────────────────────────────────────────────────

/** The size of every piece of a picture that is known by its bright pixels. */
const PIECE = { width: 24, height: 12, brightV: 200 } as const;

export const readAt = async (
  game: Pick<Game, "readSlots">,
  positions: Point[],
  region: ReadSlotsRequest["region"] = PIECE
): Promise<SlotRead[]> =>
  (
    await game.readSlots({
      positions,
      label: TIER_LABEL,
      sample: { x: 0, y: 0 },
      region,
    })
  ).slots;

export const isNear = (value: number, wanted: number): boolean =>
  Math.abs(value - wanted) <= 4;

// ── The screen ──────────────────────────────────────────────────────────────

/** On the edge of each tab's label. */
export const TAB_POINTS: Point[] = [9, 92, 175, 258].map((x) => ({ x, y: 52 }));
export const TAB_V = { picked: 195, other: 118 } as const;

const tabOf = (reads: SlotRead[]): AlchemyTab | null => {
  const picked = reads.map(({ hsv: { v } }) =>
    isNear(v, TAB_V.picked) ? true : isNear(v, TAB_V.other) ? false : null
  );
  return !picked.includes(null) &&
    picked.filter((one) => one === true).length === 1
    ? ALCHEMY_TABS[picked.indexOf(true)]!
    : null;
};

export const DOT_POINTS: Point[] = [19, 203, 386, 569].flatMap((x) =>
  Array.from({ length: DOTS }, (_, dot) => ({ x, y: 179 - 10 * dot }))
);

const isDotLit = ({ s, v }: Hsv): boolean | null =>
  s > 60 && v > 120 ? true : s < 20 && isNear(v, 28) ? false : null;

/** The "LEVEL" sign of a panel: the bright pixels of its middle, by cauldron. */
export const LEVEL_SIGN = [
  -1_850_093_184, 1_788_373_793, 1_740_649_776, -1_850_093_184,
];

/** Where the sign of a panel can stand: once for each height the Bubbles of a
 *  cauldron give it. */
export const SIGNS = BUBBLE_PLACES.flatMap((places, cauldron) =>
  [...new Set(places.map(([, y]) => panelY(y)))].map((y) => ({
    cauldron,
    y,
    point: by({ x: PANEL_X[cauldron]!, y }, 291, 118),
  }))
);

type Sign = (typeof SIGNS)[number];

/** The places a cauldron has for Bubbles, with those that have none yet. */
const PLACES = BUBBLE_PLACES[0]!.length;

const bubblesOf = (page: number, { cauldron, y }: Sign): Bubble[] =>
  Array.from({ length: PER_PAGE }, (_, i) =>
    bubbleAt(PLACES * cauldron + (page - 1) * PER_PAGE + i)
  ).filter(
    (bubble) => bubble !== null && panelCorner(bubble).y === y
  ) as Bubble[];

const PANEL = { width: 352, height: 224 } as const;

/** Whether an open panel is drawn over a dot. */
const isOver = (sign: Sign, { x, y }: Point): boolean => {
  const left = PANEL_X[sign.cauldron]!;
  return (
    x >= left - 2 &&
    x < left + PANEL.width + 2 &&
    y >= sign.y - 2 &&
    y < sign.y + PANEL.height + 2
  );
};

/** Whether the panel of an open Bubble takes, or may take, a click there. */
export const isUnderPanel = (open: Bubble, { x, y }: Point): boolean => {
  const corner = panelCorner(open);
  const margin = 20;
  return (
    x >= corner.x - margin &&
    x < corner.x + PANEL.width + margin &&
    y >= corner.y - margin &&
    y < corner.y + PANEL.height + margin
  );
};

/** The pages a cauldron can be on by its dots, where a panel hides some. */
const possiblePages = (
  points: Point[],
  dots: SlotRead[],
  sign: Sign | undefined
): number[] => {
  const hidden: number[] = [];
  const lit: number[] = [];
  for (const [i, point] of points.entries()) {
    if (sign && isOver(sign, point)) {
      hidden.push(i + 1);
      continue;
    }
    const isLit = isDotLit(dots[i]!.hsv);
    if (isLit === null) {
      return [];
    }
    if (isLit) {
      lit.push(i + 1);
    }
  }
  return lit.length > 1 ? [] : lit.length === 1 ? lit : hidden;
};

export type AlchemyScreen = {
  /** Alchemy is open when it reads. */
  tab: AlchemyTab | null;
  /** Of each cauldron, from 1. All null but on the Brewing tab. */
  pages: (number | null)[];
  /** The Bubble whose panel is open. null when none shows, too. */
  open: Bubble | null;
  /** Whether a panel shows, also one whose Bubble cannot be told. */
  hasPanel: boolean;
};

/**
 * All of it off one Frame.
 *
 * A panel high on the screen hides the dots of the High-IQ and the Kazam
 * cauldron, also when it is their own. The page is then the one of `before`,
 * read before the click that opened it: with a panel open no page turns.
 */
export const readAlchemy = async (
  game: Pick<Game, "readSlots">,
  before: readonly (number | null)[] = []
): Promise<AlchemyScreen> => {
  const reads = await readAt(game, [
    ...TAB_POINTS,
    ...DOT_POINTS,
    ...SIGNS.map(({ point }) => point),
  ]);
  const tab = tabOf(reads.slice(0, TAB_POINTS.length));
  if (tab !== "brewing") {
    return {
      tab,
      pages: CAULDRON_ORDER.map(() => null),
      open: null,
      hasPanel: false,
    };
  }
  const signs = SIGNS.filter(
    ({ cauldron }, i) =>
      reads[TAB_POINTS.length + DOT_POINTS.length + i]!.mask ===
      LEVEL_SIGN[cauldron]
  );
  const sign = signs.length === 1 ? signs[0] : undefined;
  const pages = CAULDRON_ORDER.map((_, cauldron) => {
    const from = DOTS * cauldron;
    const possible = possiblePages(
      DOT_POINTS.slice(from, from + DOTS),
      reads.slice(TAB_POINTS.length + from, TAB_POINTS.length + from + DOTS),
      sign
    ).filter(
      (page) =>
        sign?.cauldron !== cauldron || bubblesOf(page, sign).length === 1
    );
    const known = before[cauldron];
    return possible.length === 1
      ? possible[0]!
      : known && possible.includes(known)
        ? known
        : null;
  });
  const page = sign && pages[sign.cauldron];
  return {
    tab,
    pages,
    open: page ? bubblesOf(page, sign)[0]! : null,
    hasPanel: signs.length > 0,
  };
};

// ── The panel of an open Bubble ─────────────────────────────────────────────

/** The game draws a button green when all can be paid, else grey. */
export type ButtonLook = "payable" | "short";

export type PanelParts = {
  upgrade: ButtonLook | null;
  /** "none" when the Bubble takes no Particle upgrades now: a World 6 item or
   *  Bits, a cost under 100M, or no Boron. */
  particle: ButtonLook | "none" | null;
  /** The row with the prisma fragments. "none": see `isPrismatic`. */
  fragments: "shown" | "none" | null;
};

export const buttonLook = ({ h, s, v }: Hsv): ButtonLook | null =>
  isNear(h, 58) && s > 100 && v > 230
    ? "payable"
    : s < 10 && v > 205 && v < 230
      ? "short"
      : null;

/** On "Particle" of "Alternate Particle Upgrades Left:". */
export const PARTICLE_TITLE = { x: 462, y: 53, mask: -761_209_924 } as const;
/** On the plate behind it, clear of the text, and its dark plum. */
export const PARTICLE_PLATE: Point[] = [
  { x: 350, y: 72 },
  { x: 395, y: 47 },
];
const isPlum = ({ h, s, v }: Hsv): boolean =>
  isNear(h, 138) && isNear(s, 97) && isNear(v, 58);
export const PARTICLE_BUTTON: Point = { x: 620, y: 57 };

/** On the coin left of the fragments. */
export const COIN = { dx: 82, dy: 180, mask: -462_001_642 } as const;
/** Of the panel behind it. */
export const isPanelGrey = ({ s, v }: Hsv): boolean => s < 10 && isNear(v, 93);

/** All over the place where panels open on the Brewing and the Liquid tab. */
export const GROUND_POINTS: readonly Point[] = Array.from(
  { length: 15 * 31 },
  (_, i) => ({ x: 35 + 24 * (i % 31), y: 108 + 24 * Math.floor(i / 31) })
);
export const GROUND_PIECE = { width: 2, height: 2, brightV: 255 } as const;

/**
 * Whether no panel at all is open on the Brewing or the Liquid tab: the grey of
 * a panel is nowhere. The Frames of these tabs without a panel have none of it
 * at these points, and those with one have it at 34 of them or more. So
 * something that covers a panel's title does not make it "no panel".
 */
export const isWithoutPanel = async (
  game: Pick<Game, "readSlots">
): Promise<boolean> =>
  (await readAt(game, [...GROUND_POINTS], GROUND_PIECE)).every(
    ({ hsv }) => !isPanelGrey(hsv)
  );

export const readPanelParts = async (
  game: Pick<Game, "readSlots">,
  bubble: Bubble
): Promise<PanelParts> => {
  const corner = panelCorner(bubble);
  const [upgrade, coin, title, button, ...plate] = await readAt(game, [
    by(corner, 262, 170),
    by(corner, COIN.dx, COIN.dy),
    PARTICLE_TITLE,
    PARTICLE_BUTTON,
    ...PARTICLE_PLATE,
  ]);
  const hasTitle = title!.mask === PARTICLE_TITLE.mask;
  const plums = plate.filter(({ hsv }) => isPlum(hsv)).length;
  return {
    upgrade: buttonLook(upgrade!.hsv),
    particle:
      hasTitle && plums === plate.length
        ? buttonLook(button!.hsv)
        : hasTitle || plums > 0
          ? null
          : "none",
    fragments:
      coin!.mask === COIN.mask
        ? "shown"
        : coin!.bright === 0 && isPanelGrey(coin!.hsv)
          ? "none"
          : null,
  };
};

/**
 * Whether the open Bubble is prismatic. The game shows no fragments for one
 * that is, but neither for an active Bubble, which never can be, nor for an
 * account that never held one (`everHeld`, from the Save).
 */
export const isPrismatic = (
  bubble: Bubble,
  { fragments }: Pick<PanelParts, "fragments">,
  everHeld: boolean | null
): boolean | null =>
  bubble.active || fragments === "shown" || everHeld === false
    ? false
    : fragments === "none" && everHeld
      ? true
      : null;

/** The level of the open Bubble. */
export const readLevel = (
  game: Pick<Game, "readText">,
  bubble: Bubble
): Promise<number | null> => {
  const { x, y } = panelCorner(bubble);
  return readLevelText(game, { centre: x + 292, y: y + 132 });
};

/** The prisma fragments held. */
export const readFragments = (
  game: Pick<Game, "readText">,
  bubble: Bubble
): Promise<number | null> => {
  const { x, y } = panelCorner(bubble);
  return readFragmentsText(game, { centre: x + 125, y: y + 176 });
};

export type Price = {
  /** As the game prints them: `shownAmount`. */
  have: string;
  need: string;
  /** Printed red. */
  short: boolean;
};

const isWhite = ({ s, v }: Hsv): boolean => s < 10 && v > 245;
const isRed = ({ h, s, v }: Hsv): boolean =>
  (h < 5 || h > 175) && isNear(s, 75) && v > 245;

export const readPricesAt = async (
  game: Eyes,
  places: { point: Point; othersFrom?: number }[],
  isGround: (hsv: Hsv) => boolean
): Promise<(Price | null)[]> => {
  const texts = [];
  for (const { point, othersFrom } of places) {
    texts.push(await readPriceText(game, point, othersFrom));
  }
  const read = texts.filter((text) => text !== null);
  const looks = read.flatMap(({ slash, after }) => [slash, after ?? slash]);
  const colours = looks.length > 0 ? await readAt(game, looks) : [];
  return texts.map((text) => {
    if (!text) {
      return null;
    }
    const at = 2 * read.indexOf(text);
    const { hsv } = colours[at]!;
    const isWhole = text.after === null || isGround(colours[at + 1]!.hsv);
    return isWhole && (isWhite(hsv) || isRed(hsv))
      ? { have: text.have, need: text.need, short: isRed(hsv) }
      : null;
  });
};

/** What the next normal upgrade takes: the material, if it takes one, then the
 *  liquids. */
export const readPrices = (
  game: Eyes,
  bubble: Bubble
): Promise<(Price | null)[]> => {
  const corner = panelCorner(bubble);
  const count = (bubble.material ? 1 : 0) + bubble.liquids.length;
  return readPricesAt(
    game,
    Array.from({ length: count }, (_, i) => ({
      point: by(corner, i === 0 ? 47 : 165, 152),
      // The picture of the second one.
      othersFrom: i === 0 ? corner.x + 134 : undefined,
    })),
    isPanelGrey
  );
};

export type ParticlePart = {
  /** Particle upgrades left today. */
  left: number | null;
  particles: Price | null;
  liquid: Price | null;
};

/** The Particle part at the top, when `readPanelParts` says that it is there. */
export const readParticlePart = async (game: Eyes): Promise<ParticlePart> => {
  const text = await readLeftText(game, { x: 584, y: 17 + TITLE_BAR });
  const [ground] = text ? await readAt(game, [text.after]) : [];
  const [particles, liquid] = await readPricesAt(
    game,
    [
      // The picture of the liquid, and the button.
      { point: { x: 408, y: 36 + TITLE_BAR }, othersFrom: 503 },
      { point: { x: 527, y: 36 + TITLE_BAR }, othersFrom: 611 },
    ],
    isPlum
  );
  return {
    left: text && ground && isPlum(ground.hsv) ? text.left : null,
    particles: particles!,
    liquid: liquid!,
  };
};
