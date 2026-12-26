// A small stand-in for the game around the Alchemy screen: the bottom bar, the
// Codex, and the Brewing tab as the game's code answers clicks (#644). It
// draws nothing: it answers each read with what the Frames gave for that
// state. Prices are by the rules module. Time is virtual: only `wait` moves it.

import { type Bubble, bubbleAt } from "../../../../../shared/alchemy/bubbles";
import {
  barOf,
  boostPrice,
  HIGHEST_BOOST,
} from "../../../../../shared/alchemy/cauldron-jobs";
import {
  liquidCosts,
  materialCostRange,
  tagsPrice,
  vialPrice,
} from "../../../../../shared/alchemy/formulas";
import {
  LEVELS_A_CLICK,
  type LiquidUpgrade,
  liquidLevelPrice,
} from "../../../../../shared/alchemy/liquid-jobs";
import {
  type ParticlePrice,
  particlePriceAt,
} from "../../../../../shared/alchemy/particle-upgrades";
import { raisedSigils } from "../../../../../shared/alchemy/posts";
import { shownAmount } from "../../../../../shared/alchemy/shown-amount";
import { VIALS } from "../../../../../shared/alchemy/vials";
import {
  type AlchemyPost,
  type BubbleDiscounts,
  CAULDRON_ORDER,
  type SavedSigil,
} from "../../../../../types/alchemy";
import type { RawJson } from "../../../../../types/raw-json";
import type {
  Game,
  Hsv,
  Point,
  SlotRead,
  Target,
  TextPlace,
} from "../../../../game/game";
import { GIFT_BAR_POINTS } from "../../../_shared/gift-bar";
import { createFakeGame } from "../../../_shared/testing/fake-game";
import {
  ALCHEMY_TABS,
  type AlchemyTab,
  bubblePoint,
  COIN,
  DOT_POINTS,
  EXIT,
  GROUND_PIECE,
  LEVEL_SIGN,
  PAGE_ARROWS,
  pageOf,
  panelCorner,
  PARTICLE_BUTTON,
  PARTICLE_CLICK,
  PARTICLE_PLATE,
  PARTICLE_TITLE,
  prismaPoint,
  SIGNS,
  TAB_CLICKS,
  TAB_POINTS,
  TAB_V,
  TITLE_BAR,
  upgradePoint,
} from "../alchemy-screen";
import { CHARACTERS_ON_PAGE } from "../character-list";
import {
  CHARACTER_PAGES,
  LEVEL_PICTURE,
  MAX_LEVEL,
  NO_LAB_BONUS,
  NOTHING_PICKED,
  PERCENT_OFF,
  POST_PICTURES,
  SHELF_ARROWS,
  SIGIL_POSTS,
  SIGIL_POSTS_OFF,
  TITLES,
} from "../panel-marks";
import {
  BARGAIN_TAG,
  BARGAIN_TAG_PANEL,
  type Boost,
  BOOSTS,
  boostPoint,
  brewPoint,
  CAULDRON_PANELS,
  decantPoint,
  LIQUID_PANELS,
  liquidBoxPoint,
  PURCHASE,
  SHELF_ON,
  sidePoint,
  vialUpgradePoint,
} from "../panels";
import { SIGIL_PANEL, sigilPanel, sigilPoint } from "../pay-to-win-screen";
import {
  CAULDRON_POINTS,
  characterPoint,
  LIQUID_POINTS,
  LIST_ARROWS,
  postKey,
  type Station,
} from "../posts-screen";
import { shelfOffset, vialPoint } from "../vial-places";
import type { ModeDeps } from "../way-in";
import type { SimCauldron, SimLiquidLevels } from "./alchemy-save";

export type SimState = {
  at: "world" | "codex" | "alchemy";
  isQuickRef: boolean;
  tab: AlchemyTab;
  /** Of each cauldron, from 1. */
  pages: number[];
  /** `flatIndex`. */
  open: number | null;
  levels: number[];
  left: number;
  particles: number;
  liquids: number[];
  /** The liquid shop. */
  shelf: 1 | 2;
  isTagOpen: boolean;
  tags: number;
  tagsBought: number;
  storage: Record<string, number>;
  /** Where each character works, and the page of their list. */
  posts: AlchemyPost[];
  listPage: number;
  sigils: SavedSigil[];
  /** The open cauldron, liquid or Sigil: a click on a character sends it
   *  there. */
  picked: Station | null;
  /** Of each liquid, and which of the two is picked on its panel. */
  liquidLevels: SimLiquidLevels[];
  box: LiquidUpgrade | null;
  /** What waits and the Boosts of each cauldron, with the side and the Boost
   *  that are picked on its panel. The Bubbles found are those with a level. */
  cauldrons: SimCauldron[];
  side: "bubble" | "boost";
  boost: Boost | "none";
  /** The bars that were spent: "0 newBubble", "2 speed". */
  spentBars: string[];
  /** By the place in `VIALS`, with the one that is open, where its panel
   *  stands, and how far the shelf is moved. */
  vials: Record<number, number>;
  openVial: { vial: number; corner: Point } | null;
  shelfAt: number;
  fragments: number;
  /** By `flatIndex`. */
  prismatic: number[];
  /** What a click reached on the panel of a cauldron or a liquid that no
   *  character is moved with: "brew" and "decant" spend, and "box" picks what
   *  they pay for. */
  poured: ("brew" | "decant" | "box")[];
  /** Every click by its name, the lost ones too. */
  clicks: string[];
  /** The Bubble of each upgrade that the game gave. */
  bought: number[];
  /** The normal upgrades, with what each took of its material. */
  upgraded: { bubble: number; paid: number; tags: number }[];
};

export type SimOptions = {
  save: RawJson | null;
  levels: Record<number, number>;
  left: number;
  particles?: number;
  liquids?: number[];
  at?: SimState["at"];
  tab?: AlchemyTab;
  pages?: number[];
  open?: number;
  shelf?: 1 | 2;
  isTagOpen?: boolean;
  tagsBought?: number;
  storage?: Record<string, number>;
  posts?: AlchemyPost[];
  sigils?: SavedSigil[];
  liquidLevels?: SimLiquidLevels[];
  cauldrons?: SimCauldron[];
  side?: SimState["side"];
  /** Whether this bar finds a new Bubble; `nth` counts the bars spent. */
  finds?: (nth: number) => boolean;
  vials?: Record<number, number>;
  /** What a Vial level asks of its item. */
  asksForVial?: (vial: number, amount: number) => number;
  fragments?: number;
  prismatic?: number[];
  /** What the panels of the liquids show. */
  caps?: number[];
  /** How many liquids this click on DECANT takes, 1 without. */
  takes?: (nth: number) => number;
  /** How many can work at each cauldron, then at each liquid. */
  places?: number[];
  isLabBonusOff?: boolean;
  /** Characters the list does not show. */
  missing?: number[];
  /** Characters whose row does not read. */
  unreadRows?: number[];
  /** Whether the daily gift bar shows on the map. */
  hasGiftBar?: boolean;
  /** Whether what is bought in the shop has no place to go. */
  hasNoRoom?: boolean;
  /** What the game takes off a Bubble's price, with the tags held at first. */
  discounts: BubbleDiscounts;
  /** Whether the game loses this click; `nth` counts those of that name. */
  loses?: (click: string, nth: number) => boolean;
  /** How long after it is sent a click counts, ms. */
  late?: (click: string, nth: number) => number;
  /** Whether a click never lands before one that was sent earlier. */
  keepsOrder?: boolean;
  /** Called before a click counts, by its name. */
  onClick?: (click: string, state: SimState) => void;
  /** Reads that something covers: "tab", "panel", "level", "left", "price",
   *  "button", "shelf", "tag", "percent", "tag price", "purchase", "list", "sigil", "cauldron",
   *  "liquid", "liquid level", "decant", "held", "coin",
   *  "fragments", "vial", "vial level", "vial price", "side", "bars",
   *  "bar size", "boost level" or "boost progress". */
  covered?: (read: string, state: SimState) => boolean;
  /** The particles a panel asks, when that is not by the rules. */
  asks?: (bubble: number, particles: number) => number;
  /** The same of its material, and of what a Bargain Tag asks. */
  asksMaterial?: (bubble: number, amount: number, tags: number) => number;
  asksForTag?: (amount: number) => number;
  /** Whether no Frame is a new one any more. */
  isFrozen?: (state: SimState) => boolean;
};

const CODEX: Point = { x: 714, y: 537 };
const QUICK_REF: Point = { x: 593, y: 132 };
const PLUM: Hsv = { h: 138, s: 97, v: 58 };
const WHITE: Hsv = { h: 0, s: 0, v: 255 };
const RED: Hsv = { h: 0, s: 75, v: 255 };
const GREEN: Hsv = { h: 58, s: 150, v: 250 };
const GREY: Hsv = { h: 0, s: 0, v: 217 };
const ROW_GREY: Hsv = { h: 106, s: 32, v: 118 };
const PANEL_BLUE: Hsv = { h: 112, s: 215, v: 65 };
const PANEL_GREY: Hsv = { h: 0, s: 0, v: 93 };
const NO_ROOM: Hsv = { h: 0, s: 160, v: 250 };
const CLOSED: Hsv = { h: 20, s: 100, v: 90 };
const GIFT_BAR = {
  claim: { h: 20, s: 180, v: 230 },
  ground: { h: 160, s: 110, v: 230 },
} as const;
const BUBBLE_PANEL = { width: 352, height: 224 };

/** How long the fourth tab must be open before the game raises a Sigil, and how
 *  long after the click a Sigil's panel shows. */
const TAB_SHOWS_MS = 1000;
const SIGIL_SHOWS_MS = 1100;

const isIn = (
  { x, y }: Point,
  corner: Point,
  { width, height }: { width: number; height: number }
): boolean =>
  x >= corner.x &&
  x < corner.x + width &&
  y >= corner.y &&
  y < corner.y + height;
const POUR_PANEL = { width: 341, height: 212 };
/** BREW or DECANT, and the boxes of a panel, from its corner. */
const POUR_BUTTON = { x: 254, y: 160, width: 80, height: 45 };
const POUR_BOX = { width: 102, height: 38 };
const POUR_BOXES: readonly Point[] = [
  { x: 23, y: 113 },
  { x: 136, y: 113 },
  { x: 23, y: 156 },
  { x: 136, y: 156 },
];

/** What a click there hits depends on the panel that is open. */
const STATION_POINTS: readonly Point[] = [
  ...CAULDRON_POINTS,
  ...LIQUID_POINTS,
  ...[0, 1, 2, 3].flatMap((liquid) => [
    liquidBoxPoint(liquid, "cap"),
    liquidBoxPoint(liquid, "rate"),
    decantPoint(liquid),
  ]),
];

const nothing: SlotRead = {
  value: null,
  best: 99,
  nextBest: 99,
  nearest: 0,
  hsv: { h: 0, s: 0, v: 0 },
  bright: 0,
  mask: 0,
};

/** How far from each letter the next one starts, as in `alchemy-text.ts`. */
const LEVEL_WIDTHS = [21, 16, 18, 18, 17, 18, 18, 16, 18, 18];
const levelWidth = (letter: string) => LEVEL_WIDTHS[Number(letter)]!;
const priceWidth = (letter: string) =>
  letter === "1" ? 8 : letter === "." ? 4 : letter === "Q" ? 10 : 9;
const HELD_WIDTHS: Record<string, number> = { "1": 5, ".": 3, e: 6 };
const heldWidth = (letter: string) =>
  HELD_WIDTHS[letter] ?? ("MTQ".includes(letter) ? 8 : 7);
/** The text on a bar as its middle rows read: "B" as "6", and "7", "/" and "T"
 *  start further right in them. */
const heldLine = (text: string, x: number): TextPlace[] =>
  line(text, x, heldWidth).map((place) => {
    const more = { "7": 2, "/": 1, T: 3 }[place.text!] ?? 0;
    return {
      ...place,
      x: place.x + more,
      width: place.width - more,
      text: place.text === "B" ? "6" : place.text,
    };
  });
/** Which rows of a text on a bar are read, from its top. */
const HELD_ROWS = [4, 8];
/** The row below them: the foot of each "B". */
const heldFeet = (text: string, x: number): TextPlace[] =>
  line(text, x, heldWidth)
    .filter((place) => place.text === "B")
    .map((place) => ({ ...place, width: 1 }));
const widthOf = (text: string, width: (letter: string) => number): number =>
  [...text].reduce((sum, letter) => sum + width(letter), 0);
const leftWidth = (letter: string) => (letter === "1" ? 7 : 8);

const line = (
  text: string,
  x: number,
  width: (letter: string) => number
): TextPlace[] => {
  let at = x;
  return [...text].map((letter) => {
    const place = {
      x: at + 1,
      width: width(letter) - 2,
      text: letter,
      nearest: letter,
      best: 0,
      nextBest: 99,
    };
    at += width(letter);
    return place;
  });
};

const near = (a: Point, b: Point, by = 12): boolean =>
  Math.abs(a.x - b.x) <= by && Math.abs(a.y - b.y) <= by;
const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

export const createAlchemySim = (options: SimOptions) => {
  const levels = Array.from({ length: 140 }, (_, i) => options.levels[i] ?? 0);
  const state: SimState = {
    at: options.at ?? "alchemy",
    isQuickRef: false,
    tab: options.tab ?? "brewing",
    pages: [...(options.pages ?? [1, 1, 1, 1])],
    open: options.open ?? null,
    levels,
    left: options.left,
    particles: options.particles ?? 1e9,
    liquids: [...(options.liquids ?? [1e6, 1e6, 1e6, 1e6])],
    shelf: options.shelf ?? 1,
    isTagOpen: options.isTagOpen ?? false,
    tags: options.discounts.tags ?? 0,
    tagsBought: options.tagsBought ?? 0,
    storage: { ...options.storage },
    posts: [...(options.posts ?? [])],
    listPage: 1,
    sigils: options.sigils ?? [],
    picked: null,
    liquidLevels: structuredClone(options.liquidLevels ?? []),
    box: null,
    cauldrons: structuredClone(options.cauldrons ?? []),
    side: options.side ?? "bubble",
    boost: "none",
    spentBars: [],
    vials: { ...options.vials },
    openVial: null,
    shelfAt: 0,
    fragments: options.fragments ?? 0,
    prismatic: [...(options.prismatic ?? [])],
    poured: [],
    clicks: [],
    bought: [],
    upgraded: [],
  };
  let clock = 1_800_000_000_000;
  let frames = 0;
  let tabSince = clock;
  let pickedAt = 0;
  /** Clicks on their way. */
  let coming: { at: number; click: string; point: Point }[] = [];
  const logs: string[] = [];
  const isCovered = (read: string) => options.covered?.(read, state) ?? false;

  // ── The game's rules ─────────────────────────────────────────────────────

  const opened = (): Bubble | null =>
    state.at === "alchemy" && state.open !== null ? bubbleAt(state.open) : null;
  const priceOf = (bubble: Bubble): ParticlePrice => {
    const price = particlePriceAt(bubble, state.levels[bubble.flatIndex]!, {
      ...options.discounts,
      tags: state.tags,
    });
    const most =
      options.asks?.(bubble.flatIndex, price.particles.most) ??
      price.particles.most;
    return { ...price, particles: { least: most, most } };
  };
  const isPayable = (bubble: Bubble): boolean => {
    const { particles, liquids } = priceOf(bubble);
    return (
      state.left > 0 &&
      state.particles >= particles.most &&
      liquids.every(({ liquid, amount }) => state.liquids[liquid]! >= amount)
    );
  };
  const pressParticle = () => {
    const bubble = opened();
    if (bubble === null || !priceOf(bubble).open || !isPayable(bubble)) {
      return;
    }
    const { particles, liquids } = priceOf(bubble);
    state.particles -= particles.most;
    for (const { liquid, amount } of liquids) {
      state.liquids[liquid]! -= amount;
    }
    state.left--;
    state.tags = 0;
    state.levels[bubble.flatIndex]!++;
    state.bought.push(bubble.flatIndex);
  };

  const materialOf = (bubble: Bubble): number => {
    const { most } = materialCostRange(
      bubble,
      state.levels[bubble.flatIndex]!,
      { ...options.discounts, tags: state.tags }
    );
    return options.asksMaterial?.(bubble.flatIndex, most, state.tags) ?? most;
  };
  /** Of an upgrade by its material, in the order of the panel. */
  const upgradeCosts = (bubble: Bubble): { have: number; need: number }[] => [
    ...(bubble.material
      ? [
          {
            have: state.storage[bubble.material.item] ?? 0,
            need: materialOf(bubble),
          },
        ]
      : []),
    ...liquidCosts(bubble, state.levels[bubble.flatIndex]!).map(
      ({ liquid, amount }) => ({ have: state.liquids[liquid]!, need: amount })
    ),
  ];
  const canPay = (costs: { have: number; need: number }[]): boolean =>
    costs.every(({ have, need }) => have >= need);
  const pressUpgrade = () => {
    const bubble = opened();
    if (bubble === null || !canPay(upgradeCosts(bubble))) {
      return;
    }
    const paid = bubble.material ? materialOf(bubble) : 0;
    if (bubble.material) {
      state.storage[bubble.material.item]! -= paid;
    }
    for (const { liquid, amount } of liquidCosts(
      bubble,
      state.levels[bubble.flatIndex]!
    )) {
      state.liquids[liquid]! -= amount;
    }
    state.levels[bubble.flatIndex]!++;
    state.upgraded.push({ bubble: bubble.flatIndex, paid, tags: state.tags });
    state.tags = 0;
  };
  const tagCosts = (): { have: number; need: number }[] => {
    const price = tagsPrice(1, state.tagsBought);
    const need = options.asksForTag?.(price) ?? price;
    return [1, 2].map((liquid) => ({ have: state.liquids[liquid]!, need }));
  };
  const pressPurchase = () => {
    const costs = tagCosts();
    if (!state.isTagOpen || options.hasNoRoom || !canPay(costs)) {
      return;
    }
    state.liquids[1]! -= costs[0]!.need;
    state.liquids[2]! -= costs[1]!.need;
    state.tags++;
    state.tagsBought++;
  };

  const vialCosts = (vial: number): { have: number; need: number }[] => {
    const { item, liquid } = VIALS[vial]!;
    const price = vialPrice(state.vials[vial]!);
    return price === null
      ? []
      : [
          {
            have: state.storage[item] ?? 0,
            need: options.asksForVial?.(vial, price.material) ?? price.material,
          },
          { have: state.liquids[liquid]!, need: price.liquid },
        ];
  };
  const pressVialUpgrade = () => {
    if (state.openVial === null) {
      return;
    }
    const { vial } = state.openVial;
    const costs = vialCosts(vial);
    if (costs.length === 0 || !canPay(costs)) {
      return;
    }
    state.storage[VIALS[vial]!.item]! -= costs[0]!.need;
    state.liquids[VIALS[vial]!.liquid]! -= costs[1]!.need;
    state.vials[vial]!++;
  };
  /** The nearest Vial that is found opens; its panel stands beside it. */
  const pressVial = (vial: number) => {
    const { x, y } = vialPoint(vial, state.shelfAt);
    const left = x - 52 + 6;
    const top = y - 52 - TITLE_BAR;
    state.openVial =
      state.openVial?.vial === vial
        ? null
        : {
            vial,
            corner: {
              x: left - 353 > 15 ? left - 353 : left + 96,
              y: Math.max(70, Math.min(219, top - 30)) + TITLE_BAR,
            },
          };
  };
  const vialNear = ({ x, y }: Point): number | null => {
    const [first] = Object.entries(state.vials)
      .filter(([, level]) => level > 0)
      .map(([vial]) => {
        const at = vialPoint(Number(vial), state.shelfAt);
        return { vial: Number(vial), far: Math.hypot(at.x - x, at.y - y) };
      })
      .filter(({ far }) => far < 53)
      .toSorted((a, b) => a.far - b.far);
    return first?.vial ?? null;
  };
  const nameOnShelf = (point: Point): string => {
    const panel = state.openVial;
    if (panel && isIn(point, panel.corner, { width: 352, height: 224 })) {
      return same(point, vialUpgradePoint(panel.corner))
        ? "raise vial"
        : "panel";
    }
    if (point.y >= 420 + TITLE_BAR && point.y < 463 + TITLE_BAR) {
      return `bar ${point.x}`;
    }
    const vial = vialNear(point);
    return vial === null ? "other" : `vial ${vial}`;
  };

  /** The game draws the row, and takes USE, on a Bubble that can become one. */
  const canBePrisma = (bubble: Bubble): boolean =>
    !(bubble.active || state.prismatic.includes(bubble.flatIndex));
  const pressUse = () => {
    const bubble = opened();
    if (bubble && canBePrisma(bubble) && state.fragments >= 10) {
      state.fragments = Math.max(0.01, Math.round(state.fragments - 10));
      state.prismatic.push(bubble.flatIndex);
    }
  };

  const foundIn = (cauldron: number): number =>
    state.levels
      .slice(35 * cauldron, 35 * (cauldron + 1))
      .filter((level) => level > 0).length;
  const barsOf = (cauldron: number): number =>
    Math.floor(state.cauldrons[cauldron]!.progress / barOf(foundIn(cauldron)));
  /** As the game does on the release of BREW. A new Bubble past the last one is
   *  made too. */
  const pressBrew = () => {
    const { picked, side, boost } = state;
    if (
      picked?.at !== "cauldron" ||
      state.cauldrons.length === 0 ||
      barsOf(picked.cauldron) < 1
    ) {
      return;
    }
    const cauldron = state.cauldrons[picked.cauldron]!;
    const found = foundIn(picked.cauldron);
    const bar = barOf(found);
    if (side === "bubble") {
      cauldron.progress -= bar;
      state.spentBars.push(`${picked.cauldron} newBubble`);
      if (options.finds?.(state.spentBars.length)) {
        state.levels[35 * picked.cauldron + found] = 1;
      }
      return;
    }
    if (boost === "none" || cauldron[boost].level >= HIGHEST_BOOST) {
      return;
    }
    cauldron.progress -= bar;
    state.spentBars.push(`${picked.cauldron} ${boost}`);
    const one = cauldron[boost];
    one.progress += bar;
    for (let i = 0; i < LEVELS_A_CLICK; i++) {
      if (one.progress >= boostPrice(one.level, 0)) {
        one.progress -= boostPrice(one.level, 0);
        one.level = Math.min(HIGHEST_BOOST, one.level + 1);
      }
    }
  };

  let decants = 0;
  /** As the game does for each liquid that DECANT takes. */
  const pressDecant = () => {
    const { picked, box } = state;
    decants++;
    if (picked?.at !== "liquid" || box === null) {
      return;
    }
    const one = state.liquidLevels[picked.liquid]![box];
    for (let n = options.takes?.(decants) ?? 1; n > 0; n--) {
      if (state.liquids[picked.liquid]! < 1) {
        return;
      }
      state.liquids[picked.liquid]!--;
      one.progress++;
      for (let i = 0; i < LEVELS_A_CLICK; i++) {
        if (one.progress >= liquidLevelPrice(one.level)) {
          one.progress -= liquidLevelPrice(one.level);
          one.level++;
        }
      }
    }
  };

  // ── Who works where ──────────────────────────────────────────────────────

  const placesOf = (station: Station): number =>
    station.at === "sigil"
      ? 4
      : (options.places?.[
          station.at === "cauldron" ? station.cauldron : 4 + station.liquid
        ] ?? 2);
  const pressCharacter = (character: number) => {
    const { picked, posts } = state;
    if (picked === null || posts[character] === undefined) {
      return;
    }
    if (postKey(posts[character]) === postKey(picked)) {
      posts[character] = "none";
    } else if (
      posts.filter((post) => postKey(post) === postKey(picked)).length <
      placesOf(picked)
    ) {
      posts[character] = picked;
    }
  };
  const pick = (station: Station) => {
    const isSame =
      state.picked !== null && postKey(state.picked) === postKey(station);
    if (
      station.at === "sigil" &&
      station.sigil > 0 &&
      (state.sigils[station.sigil - 1]?.tier ?? -1) < 0
    ) {
      return;
    }
    state.open = null;
    state.picked = isSame ? null : station;
    state.box = null;
    state.boost = "none";
    pickedAt = clock;
  };
  const pickedPanel = (): { corner: Point; size: typeof POUR_PANEL } | null => {
    const { picked } = state;
    return picked === null
      ? null
      : picked.at === "sigil"
        ? { corner: sigilPanel(picked.sigil), size: SIGIL_PANEL }
        : {
            corner:
              picked.at === "cauldron"
                ? CAULDRON_PANELS[picked.cauldron]!
                : LIQUID_PANELS[picked.liquid]!,
            size: POUR_PANEL,
          };
  };
  const stationNear = (point: Point): string | null => {
    const { picked } = state;
    if (picked?.at === "cauldron" && state.cauldrons.length > 0) {
      const { cauldron } = picked;
      if (same(point, brewPoint(cauldron))) {
        return "brew";
      }
      const side = (["bubble", "boost"] as const).find((one) =>
        same(point, sidePoint(cauldron, one))
      );
      const boost = BOOSTS.find((one) =>
        same(point, boostPoint(cauldron, one))
      );
      if (side || boost) {
        return side ? `side ${side}` : `boost ${boost}`;
      }
    }
    if (picked?.at === "liquid" && state.liquidLevels.length > 0) {
      const box = (["cap", "rate"] as const).find((one) =>
        same(point, liquidBoxPoint(picked.liquid, one))
      );
      if (box) {
        return box;
      }
      if (same(point, decantPoint(picked.liquid))) {
        return "decant";
      }
    }
    const panel = pickedPanel();
    if (panel && isIn(point, panel.corner, panel.size)) {
      const { x, y } = panel.corner;
      const at = { x: point.x - x, y: point.y - y };
      const kind = state.picked?.at;
      if (kind === "sigil") {
        return "place";
      }
      if (isIn(at, POUR_BUTTON, POUR_BUTTON)) {
        return kind === "cauldron" ? "brew" : "decant";
      }
      // A liquid has the lower two.
      const box = POUR_BOXES.slice(kind === "cauldron" ? 0 : 2).findIndex(
        (one) => isIn(at, one, POUR_BOX)
      );
      return box === -1
        ? "place"
        : kind === "liquid" && state.liquidLevels.length > 0
          ? `box ${box === 0 ? "cap" : "rate"}`
          : "box";
    }
    if (state.tab === "payToWin") {
      const sigil = state.sigils.findIndex((_, i) =>
        near(point, sigilPoint(i), 20)
      );
      return sigil === -1 ? null : `sigil ${sigil}`;
    }
    if (
      (state.posts.length === 0 &&
        state.liquidLevels.length === 0 &&
        state.cauldrons.length === 0) ||
      state.tab === "vials"
    ) {
      return null;
    }
    const isBrewing = state.tab === "brewing";
    const index = (isBrewing ? CAULDRON_POINTS : LIQUID_POINTS).findIndex(
      (one) => near(point, one)
    );
    return index === -1
      ? null
      : `${isBrewing ? "cauldron" : "liquid"} ${index}`;
  };

  const listNear = (point: Point): string | null => {
    if (near(point, LIST_ARROWS.on)) {
      return "list on";
    }
    if (near(point, LIST_ARROWS.back)) {
      return "list back";
    }
    if (point.x < 793) {
      return null;
    }
    const row = Array.from({ length: CHARACTERS_ON_PAGE }).findIndex((_, i) =>
      near(point, characterPoint(i), 34)
    );
    return row === -1
      ? null
      : `character ${row + CHARACTERS_ON_PAGE * (state.listPage - 1)}`;
  };

  // ── Clicks ───────────────────────────────────────────────────────────────

  const bubbleNear = (point: Point): number | null => {
    for (let i = 0; i < 140; i++) {
      const bubble = bubbleAt(i);
      if (
        bubble !== null &&
        state.levels[i]! > 0 &&
        pageOf(bubble) ===
          state.pages[CAULDRON_ORDER.indexOf(bubble.cauldron)] &&
        near(point, bubblePoint(bubble), 16)
      ) {
        return i;
      }
    }
    return null;
  };

  const nameOf = (point: Point): string => {
    if (state.at !== "alchemy") {
      return near(point, CODEX)
        ? "codex"
        : near(point, QUICK_REF)
          ? "quick ref"
          : near(point, { x: 460, y: 347 })
            ? "alchemy"
            : "other";
    }
    if (near(point, EXIT)) {
      return "exit";
    }
    const tab = ALCHEMY_TABS.find((one) => near(point, TAB_CLICKS[one]));
    if (tab !== undefined) {
      return `tab ${tab}`;
    }
    const post =
      opened() === null && !state.isTagOpen
        ? (listNear(point) ?? stationNear(point))
        : listNear(point);
    if (post !== null) {
      return post;
    }
    if (state.tab === "liquid") {
      return state.isTagOpen && near(point, PURCHASE, 20)
        ? "purchase"
        : state.isTagOpen && point.x >= 448 && point.y < 326
          ? "panel"
          : near(point, SHELF_ON)
            ? "shelf"
            : near(point, BARGAIN_TAG, 40) && state.shelf === 2
              ? "tag"
              : "other";
    }
    if (state.tab === "vials") {
      return nameOnShelf(point);
    }
    if (state.tab !== "brewing") {
      return "other";
    }
    const open = opened();
    if (open !== null) {
      if (near(point, PARTICLE_CLICK)) {
        return `particle ${open.flatIndex}`;
      }
      if (near(point, upgradePoint(open), 12)) {
        return `upgrade ${open.flatIndex}`;
      }
      if (same(point, prismaPoint(open))) {
        return `use ${open.flatIndex}`;
      }
      const { x, y } = panelCorner(open);
      if (
        point.x >= x &&
        point.x < x + 352 &&
        point.y >= y &&
        point.y < y + 224
      ) {
        return "panel";
      }
    }
    for (const [cauldron, { on, back }] of PAGE_ARROWS.entries()) {
      if (near(point, on)) {
        return `on ${cauldron}`;
      }
      if (near(point, back)) {
        return `back ${cauldron}`;
      }
    }
    const bubble = bubbleNear(point);
    return bubble === null ? "other" : `bubble ${bubble}`;
  };

  const act = (click: string) => {
    const [what, of] = click.split(" ") as [string, string | undefined];
    switch (what) {
      case "codex":
        state.at = state.at === "codex" ? "world" : "codex";
        state.isQuickRef = false;
        return;
      case "quick":
        state.isQuickRef = state.at === "codex";
        return;
      case "alchemy":
        if (state.at === "codex" && state.isQuickRef) {
          state.at = "alchemy";
          tabSince = clock;
          state.picked = null;
          state.open = null;
        }
        return;
      case "exit":
        state.at = "world";
        state.open = null;
        return;
      case "side":
        state.side = of as SimState["side"];
        return;
      case "boost":
        state.boost = of as Boost;
        return;
      case "brew":
        state.poured.push(what);
        pressBrew();
        return;
      case "vial":
        pressVial(Number(of));
        return;
      case "bar":
        state.openVial = null;
        state.shelfAt = shelfOffset(Number(of));
        return;
      case "raise":
        pressVialUpgrade();
        return;
      case "tab":
        state.openVial = null;
        state.tab = of as AlchemyTab;
        tabSince = clock;
        state.picked = null;
        state.open = null;
        state.isTagOpen = false;
        return;
      case "on": {
        const cauldron = Number(of);
        const next = 35 * cauldron + 5 * state.pages[cauldron]!;
        if (state.pages[cauldron]! < 7 && state.levels[next]! > 0) {
          state.pages[cauldron]!++;
          state.open = null;
        }
        return;
      }
      case "list":
        state.listPage =
          of === "on"
            ? Math.min(
                Math.ceil(state.posts.length / CHARACTERS_ON_PAGE),
                state.listPage + 1
              )
            : Math.max(1, state.listPage - 1);
        return;
      case "character":
        pressCharacter(Number(of));
        return;
      case "sigil":
        pick({ at: "sigil", sigil: Number(of) });
        return;
      case "cauldron":
        pick({ at: "cauldron", cauldron: Number(of) });
        return;
      case "liquid":
        pick({ at: "liquid", liquid: Number(of) });
        return;
      case "cap":
      case "rate":
        state.box = state.box === what ? null : what;
        return;
      case "decant":
        state.poured.push(what);
        pressDecant();
        return;
      case "back":
        if (state.pages[Number(of)]! > 1) {
          state.pages[Number(of)]!--;
          state.open = null;
        }
        return;
      case "bubble":
        state.picked = null;
        state.open = state.open === Number(of) ? null : Number(of);
        return;
      case "particle":
        pressParticle();
        return;
      case "upgrade":
        // Of the Bubble that is open by then, as in the game.
        pressUpgrade();
        return;
      case "use":
        pressUse();
        return;
      case "shelf":
        state.shelf = 2;
        return;
      case "tag":
        if (state.tab === "liquid") {
          state.isTagOpen = !state.isTagOpen;
        }
        return;
      case "box":
        // Meant for another panel, but it picks or drops this one all the same.
        state.poured.push(what);
        if (of === "cap" || of === "rate") {
          state.box = state.box === of ? null : of;
        }
        return;
      case "purchase":
        pressPurchase();
    }
  };

  // ── Reads ────────────────────────────────────────────────────────────────

  const priceTexts = (bubble: Bubble) => {
    const { particles, liquids } = priceOf(bubble);
    const [{ liquid, amount } = { liquid: 0, amount: 0 }] = liquids;
    return [
      {
        x: 408,
        text: `${shownAmount(state.particles)}/${shownAmount(particles.most)}`,
        isShort: state.particles < particles.most,
      },
      {
        x: 527,
        text: `${shownAmount(state.liquids[liquid]!)}/${shownAmount(amount)}`,
        isShort: state.liquids[liquid]! < amount,
      },
    ];
  };

  const costTexts = (corner: Point, costs: { have: number; need: number }[]) =>
    costs.map(({ have, need }, i) => ({
      x: corner.x + (i === 0 ? 47 : 165),
      text: `${shownAmount(have)}/${shownAmount(need)}`,
      isShort: have < need,
    }));
  /** The costs at the foot of the panel that is open. */
  const footTexts = () => {
    const open = opened();
    if (state.at !== "alchemy") {
      return null;
    }
    if (state.tab === "liquid" && state.isTagOpen) {
      return {
        corner: BARGAIN_TAG_PANEL,
        isHidden: isCovered("tag price"),
        texts: costTexts(BARGAIN_TAG_PANEL, tagCosts()),
      };
    }
    if (state.tab === "vials" && state.openVial !== null) {
      const { vial, corner } = state.openVial;
      return {
        corner,
        isHidden: isCovered("vial price"),
        texts: costTexts(corner, vialCosts(vial)),
      };
    }
    return state.tab === "brewing" && open !== null
      ? {
          corner: panelCorner(open),
          isHidden: isCovered("price"),
          texts: costTexts(panelCorner(open), upgradeCosts(open)),
        }
      : null;
  };
  const footColour = (point: Point): Hsv | null => {
    const foot = footTexts();
    const row = foot && point.y - foot.corner.y - 152;
    if (foot === null || (row !== 5 && row !== 8)) {
      return null;
    }
    const at = foot.texts.findLast(({ x }) => point.x >= x);
    const end =
      at &&
      at.x + [...at.text].reduce((sum, letter) => sum + priceWidth(letter), 0);
    return at === undefined || point.x >= end! - 1
      ? PANEL_GREY
      : at.isShort
        ? RED
        : WHITE;
  };

  const readShop = (point: Point, brightV: number): Partial<SlotRead> => {
    const corner = BARGAIN_TAG_PANEL;
    if (state.isTagOpen && !isCovered("tag")) {
      if (same(point, { x: corner.x + 171, y: corner.y + 22 })) {
        return { mask: TITLES.bargainTag };
      }
      if (same(point, { x: 685, y: 190 })) {
        return isCovered("percent")
          ? {}
          : { mask: PERCENT_OFF[Math.min(8, state.tags)]![1] };
      }
      if (same(point, { x: corner.x + 258, y: corner.y + 175 })) {
        return {
          hsv: isCovered("purchase")
            ? PLUM
            : options.hasNoRoom
              ? NO_ROOM
              : canPay(tagCosts())
                ? GREEN
                : GREY,
        };
      }
    }
    if (isCovered("shelf")) {
      return {};
    }
    const isLit = brightV === 200;
    if (point.x === 224) {
      return state.shelf === 1
        ? { mask: isLit ? 0 : SHELF_ARROWS.left[0]! }
        : { mask: isLit ? SHELF_ARROWS.left[1]! : 7 };
    }
    if (point.x === 561) {
      return state.isTagOpen
        ? { mask: 5 }
        : state.shelf === 1
          ? { mask: isLit ? SHELF_ARROWS.right[0]! : 7 }
          : { mask: isLit ? 0 : SHELF_ARROWS.right[1]! };
    }
    return {};
  };

  /** A row of the list of characters, and its page. */
  const readList = ({ x, y }: Point): Partial<SlotRead> | null => {
    if (state.posts.length === 0 || x < 793 || isCovered("list")) {
      return null;
    }
    if (x === 875 && y === 475) {
      return { mask: CHARACTER_PAGES[state.listPage - 1]! };
    }
    const row = Math.floor((y - 46) / 69);
    const character = row + CHARACTERS_ON_PAGE * (state.listPage - 1);
    if (options.unreadRows?.includes(character)) {
      return { mask: 5 };
    }
    const post = options.missing?.includes(character)
      ? undefined
      : state.posts[character];
    if (post === undefined) {
      return { hsv: ROW_GREY };
    }
    const at = y - 69 * row;
    if (x === 937 && at === 98) {
      return { mask: LEVEL_PICTURE };
    }
    const isSigil = post !== "none" && post.at === "sigil";
    if (x === 892 && at === 79) {
      return isSigil
        ? {
            mask: (options.isLabBonusOff ? SIGIL_POSTS_OFF : SIGIL_POSTS)[
              post.sigil
            ]!,
          }
        : { mask: 5 };
    }
    if (isSigil || x !== 905 || at !== 75) {
      return {};
    }
    if (post === "none") {
      return { mask: POST_PICTURES.nobody };
    }
    if (post.at === "liquid") {
      return { mask: POST_PICTURES.liquids[post.liquid]! };
    }
    const { mask, hue } = POST_PICTURES.cauldrons[post.cauldron]!;
    return { mask, hsv: { h: hue, s: 200, v: 255 } };
  };

  /** The open panel of a cauldron, a liquid or a Sigil. */
  const readPickedPanel = (point: Point): Partial<SlotRead> | null => {
    const { picked, tab } = state;
    const panel = pickedPanel();
    if (tab === "payToWin") {
      const isShown =
        picked !== null && clock >= pickedAt + SIGIL_SHOWS_MS && panel !== null;
      if (isCovered("sigil") || state.sigils.length === 0) {
        return null;
      }
      return isShown
        ? isIn(point, panel.corner, panel.size)
          ? { hsv: PANEL_BLUE }
          : null
        : point.x === 267 && point.y === 462
          ? {
              mask: options.isLabBonusOff
                ? NO_LAB_BONUS[0]!
                : NOTHING_PICKED.sigil,
            }
          : null;
    }
    if (picked === null || panel === null || picked.at === "sigil") {
      return null;
    }
    const { corner } = panel;
    if (picked.at === "cauldron" && state.cauldrons.length > 0) {
      if (same(point, { x: corner.x + 262, y: corner.y + 183 })) {
        const isLit = barsOf(picked.cauldron) > 0 && state.boost !== "none";
        return { hsv: isLit ? GREEN : GREY };
      }
      const letter = [252, 299].indexOf(point.x - corner.x);
      if (letter !== -1 && point.y === corner.y + 139) {
        const isPicked = (state.side === "bubble") === (letter === 0);
        return {
          hsv: isCovered("side")
            ? PLUM
            : isPicked
              ? WHITE
              : { ...WHITE, v: 153 },
        };
      }
      const box = BOOSTS.find((_, i) =>
        same(point, {
          x: corner.x + 24 + 113 * (i % 2),
          y: corner.y + 133 + 43 * Math.floor(i / 2),
        })
      );
      if (box) {
        return { hsv: state.boost === box ? GREEN : PANEL_GREY };
      }
    }
    if (picked.at === "liquid" && state.liquidLevels.length > 0) {
      if (same(point, { x: corner.x + 262, y: corner.y + 183 })) {
        const isPayable =
          state.box !== null && state.liquids[picked.liquid]! >= 1;
        return { hsv: isCovered("decant") ? PLUM : isPayable ? GREEN : GREY };
      }
      const box = (["cap", "rate"] as const).find((_, i) =>
        same(point, { x: corner.x + 24 + 113 * i, y: corner.y + 176 })
      );
      if (box) {
        return { hsv: state.box === box ? GREEN : PANEL_GREY };
      }
    }
    return same(point, { x: corner.x + 171, y: corner.y + 22 }) &&
      !isCovered(picked.at)
      ? {
          mask:
            picked.at === "cauldron"
              ? TITLES.cauldrons[picked.cauldron]!
              : TITLES.liquids[picked.liquid]!,
        }
      : null;
  };

  const readVial = (point: Point): Partial<SlotRead> => {
    if (state.openVial === null) {
      return {};
    }
    const { vial, corner } = state.openVial;
    const costs = vialCosts(vial);
    if (same(point, { x: corner.x + 171, y: corner.y + 22 })) {
      return { mask: TITLES.vials[vial]! };
    }
    if (same(point, { x: corner.x + 262, y: corner.y + 170 })) {
      return { hsv: costs.length > 0 && canPay(costs) ? GREEN : GREY };
    }
    return point.y === corner.y + 158 && costs.length === 0
      ? { mask: MAX_LEVEL }
      : {};
  };

  /** Whether a panel is drawn there, on the Brewing and the Liquid tab. */
  const isOnPanel = (point: Point): boolean => {
    const picked = pickedPanel();
    const open = opened();
    return (
      (picked !== null && isIn(point, picked.corner, picked.size)) ||
      (open !== null && isIn(point, panelCorner(open), BUBBLE_PANEL)) ||
      (state.isTagOpen && isIn(point, BARGAIN_TAG_PANEL, BUBBLE_PANEL))
    );
  };

  const readPoint = (point: Point, brightV: number): Partial<SlotRead> => {
    if (state.at !== "alchemy") {
      const part = GIFT_BAR_POINTS.findIndex((one) => same(one, point));
      return options.hasGiftBar && part !== -1
        ? { hsv: GIFT_BAR[part < 2 ? "claim" : "ground"] }
        : {};
    }
    if (brightV === GROUND_PIECE.brightV) {
      return isOnPanel(point) ? { hsv: PANEL_GREY } : {};
    }
    const post = readList(point) ?? readPickedPanel(point);
    if (post !== null) {
      return post;
    }
    const tab = TAB_POINTS.findIndex((one) => same(one, point));
    if (tab !== -1) {
      return isCovered("tab")
        ? {}
        : {
            hsv: {
              ...CLOSED,
              v: ALCHEMY_TABS[tab] === state.tab ? TAB_V.picked : TAB_V.other,
            },
          };
    }
    const foot = footColour(point);
    if (foot !== null) {
      return { hsv: foot };
    }
    if (state.tab === "liquid") {
      return readShop(point, brightV);
    }
    if (state.tab === "vials") {
      return readVial(point);
    }
    if (state.tab !== "brewing") {
      return {};
    }
    const dot = DOT_POINTS.findIndex((one) => same(one, point));
    if (dot !== -1) {
      const isLit = state.pages[Math.floor(dot / 8)] === (dot % 8) + 1;
      return {
        hsv: isLit ? { h: 30, s: 120, v: 200 } : { h: 0, s: 0, v: 28 },
      };
    }
    const open = opened();
    if (open === null) {
      return {};
    }
    const sign = SIGNS.find((one) => same(one.point, point));
    if (sign !== undefined) {
      const isIts =
        sign.cauldron === CAULDRON_ORDER.indexOf(open.cauldron) &&
        sign.y === panelCorner(open).y;
      return {
        mask: isIts && !isCovered("panel") ? LEVEL_SIGN[sign.cauldron] : 5,
      };
    }
    const { x, y } = panelCorner(open);
    if (same(point, { x: x + 262, y: y + 170 })) {
      return {
        hsv: isCovered("button")
          ? PLUM
          : canPay(upgradeCosts(open))
            ? GREEN
            : GREY,
      };
    }
    if (same(point, { x: x + COIN.dx, y: y + COIN.dy })) {
      return isCovered("coin")
        ? { bright: 1 }
        : canBePrisma(open) && state.fragments > 0
          ? { mask: COIN.mask, bright: 50 }
          : { hsv: PANEL_GREY };
    }
    if (!priceOf(open).open) {
      return {};
    }
    if (same(point, PARTICLE_TITLE)) {
      return { mask: PARTICLE_TITLE.mask };
    }
    if (PARTICLE_PLATE.some((one) => same(one, point))) {
      return { hsv: PLUM };
    }
    if (same(point, PARTICLE_BUTTON)) {
      return {
        hsv: isCovered("button") ? PLUM : isPayable(open) ? GREEN : GREY,
      };
    }
    if (point.y === 73) {
      const [particles, liquid] = priceTexts(open);
      return {
        hsv: (point.x < 503 ? particles! : liquid!).isShort ? RED : WHITE,
      };
    }
    // Right of a text.
    return { hsv: PLUM };
  };

  /** "123" of "CAP~123", and what is held of the open liquid and its cap. */
  const liquidTexts = (y: number, height: number): TextPlace[] | null => {
    const { picked } = state;
    if (picked?.at !== "liquid" || state.liquidLevels.length === 0) {
      return null;
    }
    const { x, y: top } = LIQUID_PANELS[picked.liquid]!;
    if (y === top + 160 && height === 12) {
      return isCovered("liquid level")
        ? []
        : (["cap", "rate"] as const).flatMap((box, i) => {
            const text = String(state.liquidLevels[picked.liquid]![box].level);
            const words = box === "cap" ? 52 : 62;
            const width = widthOf(text, priceWidth);
            const start = Math.round(x + 74 + 113 * i - (words + width) / 2);
            return line(text, start + words, priceWidth);
          });
    }
    if (y === top + 63 || y === top + 67) {
      const held = state.liquids[picked.liquid]!;
      const have =
        held < 100 ? String(Math.round(held * 10) / 10) : shownAmount(held);
      const text = `${have}/${shownAmount(options.caps?.[picked.liquid] ?? 0)}`;
      const from = Math.round(x + 172 - widthOf(text, heldWidth) / 2);
      return isCovered("held")
        ? []
        : (height === 4 ? heldLine : heldFeet)(text, from);
    }
    return null;
  };

  /** How many bars wait, on the plate of the open cauldron. */
  const barsShown = (): TextPlace[] => {
    const { picked } = state;
    if (
      state.at !== "alchemy" ||
      picked?.at !== "cauldron" ||
      state.cauldrons.length === 0 ||
      isCovered("bars")
    ) {
      return [];
    }
    const text = String(barsOf(picked.cauldron));
    const { x } = CAULDRON_PANELS[picked.cauldron]!;
    return line(
      text,
      Math.round(x + 30 - widthOf(text, priceWidth) / 2),
      priceWidth
    );
  };

  /** The size of a bar, and on the side of the Boosts "12" of "SPEED~12"
   *  with what is stored below it. */
  const cauldronTexts = (
    x: number,
    y: number,
    height: number
  ): TextPlace[] | null => {
    const { picked } = state;
    if (picked?.at !== "cauldron" || state.cauldrons.length === 0) {
      return null;
    }
    const corner = CAULDRON_PANELS[picked.cauldron]!;
    const at = y - corner.y;
    const onBar = (text: string, centre: number) =>
      (height === 4 ? heldLine : heldFeet)(
        text,
        Math.round(corner.x + centre - widthOf(text, heldWidth) / 2)
      );
    const small = (amount: number) =>
      amount < 10
        ? String(Math.round(amount * 100) / 100)
        : shownAmount(amount);
    const cauldron = state.cauldrons[picked.cauldron]!;
    if (HELD_ROWS.includes(at - 59)) {
      const bar = barOf(foundIn(picked.cauldron));
      return isCovered("bar size")
        ? []
        : onBar(`${small(cauldron.progress)}/${small(bar)}`, 172);
    }
    const row = [117, 160].indexOf(at);
    if (height === 12 && row !== -1) {
      const words = [71, 62, 63, 72];
      return isCovered("boost level") || state.side === "bubble"
        ? []
        : BOOSTS.flatMap((boost, i) => {
            if (Math.floor(i / 2) !== row) {
              return [];
            }
            const text = String(cauldron[boost].level);
            const width = widthOf(text, priceWidth);
            const start = Math.round(
              corner.x + 74 + 113 * (i % 2) - (words[i]! + width) / 2
            );
            return line(text, start + words[i]!, priceWidth);
          });
    }
    const progressRow = [133, 176].findIndex((top) =>
      HELD_ROWS.includes(at - top)
    );
    if (progressRow !== -1) {
      const boost = BOOSTS[2 * progressRow + (x - corner.x > 74 ? 1 : 0)]!;
      const { level, progress } = cauldron[boost];
      return isCovered("boost progress") || level >= HIGHEST_BOOST
        ? []
        : onBar(
            `${shownAmount(progress)}/${shownAmount(boostPrice(level, 0))}`,
            x - corner.x > 74 ? 187 : 74
          );
    }
    return null;
  };

  const readLine = (x: number, y: number, height: number): TextPlace[] => {
    const ofCauldron =
      state.at === "alchemy" ? cauldronTexts(x, y, height) : null;
    if (ofCauldron !== null) {
      return ofCauldron;
    }
    const ofLiquid = state.at === "alchemy" ? liquidTexts(y, height) : null;
    if (ofLiquid !== null) {
      return ofLiquid;
    }
    const foot = footTexts();
    if (foot !== null && height < 20 && y === foot.corner.y + 152) {
      return foot.isHidden
        ? []
        : foot.texts.flatMap(({ x, text }) => line(text, x, priceWidth));
    }
    if (state.tab === "vials" && state.openVial !== null && height === 20) {
      const { vial, corner } = state.openVial;
      const text = String(state.vials[vial]);
      return isCovered("vial level") || y !== corner.y + 132
        ? []
        : line(
            text,
            Math.floor(corner.x + 292 - widthOf(text, levelWidth) / 2),
            levelWidth
          );
    }
    const open = opened();
    if (open === null || state.tab !== "brewing") {
      return [];
    }
    const corner = panelCorner(open);
    if (height === 20) {
      const text = String(state.levels[open.flatIndex]);
      const width = [...text].reduce((sum, one) => sum + levelWidth(one), 0);
      return isCovered("level") || y !== corner.y + 132
        ? []
        : line(text, Math.floor(corner.x + 292 - width / 2), levelWidth);
    }
    if (height === 12 && y === corner.y + 176) {
      const text = `${Math.round(state.fragments)}/10`;
      return isCovered("fragments") ||
        !canBePrisma(open) ||
        state.fragments <= 0
        ? []
        : line(
            text,
            Math.round(corner.x + 125 - widthOf(text, priceWidth) / 2),
            priceWidth
          );
    }
    if (!priceOf(open).open) {
      return [];
    }
    if (y === 49) {
      return isCovered("left") ? [] : line(String(state.left), 584, leftWidth);
    }
    return y !== 68 || isCovered("price")
      ? []
      : priceTexts(open).flatMap(({ x, text }) => line(text, x, priceWidth));
  };

  const frame = (): string =>
    options.isFrozen?.(state) ? "frozen" : String(frames++);

  const fake = createFakeGame(
    ({ image }) => {
      const digit = /alchemy\/count\/digit_(\d)$/.exec(image)?.[1];
      if (digit !== undefined) {
        return barsShown()
          .filter(({ text }) => text === digit)
          .map(({ x }) => ({ x: x + 3, y: 0 }));
      }
      switch (image) {
        case "ui/codex":
          return [CODEX];
        case "ui/map/world-2/alchemy/upgrade_word":
          return state.at === "alchemy" &&
            state.tab === "vials" &&
            state.openVial !== null &&
            !isCovered("vial")
            ? [
                {
                  x: state.openVial.corner.x + 291,
                  y: state.openVial.corner.y + 176,
                },
              ]
            : [];
        case "ui/codex/quik-ref":
          return state.at === "codex" ? [QUICK_REF] : [];
        case "ui/codex/quik-ref/storage/storage":
          return state.at === "codex" && state.isQuickRef
            ? [{ x: 563, y: 243 }]
            : [];
        default:
          return [];
      }
    },
    ({ positions, region }) => ({
      slots: positions.map((point) => ({
        ...nothing,
        ...readPoint(point, region.brightV),
      })),
      timedOut: false,
      frame: frame(),
    }),
    ({ region: { x, y, width, height } }) => {
      const places = readLine(x, y, height).filter(
        (place) => place.x >= x && place.x + place.width <= x + width
      );
      return {
        text: places.map(({ text }) => text).join(""),
        places,
        frame: frame(),
      };
    }
  );

  const raise = () => {
    if (
      state.at === "alchemy" &&
      state.tab === "payToWin" &&
      clock >= tabSince + TAB_SHOWS_MS
    ) {
      state.sigils = raisedSigils(state.sigils);
    }
  };
  const land = () => {
    const now = coming.filter(({ at }) => at <= clock);
    coming = coming.filter(({ at }) => at > clock);
    for (const { click, point } of now) {
      // What it hits is told when it lands: a panel may lie there by then.
      const isOnStation = STATION_POINTS.some((one) => same(one, point));
      act(isOnStation ? nameOf(point) : click);
    }
  };

  const wait = async (ms: number) => {
    clock += ms;
    land();
    raise();
  };

  const deps: ModeDeps = {
    game: {
      ...fake.game,
      waitFor: (async (
        target: Target,
        { timeoutMs }: { timeoutMs: number }
      ) => {
        for (const end = clock + timeoutMs; ;) {
          const seen = await fake.game.look(target);
          if (seen.length > 0 || clock >= end) {
            return seen;
          }
          await wait(100);
        }
      }) as Game["waitFor"],
      click: async (point) => {
        const click = nameOf(point);
        options.onClick?.(click, state);
        state.clicks.push(click);
        const nth = state.clicks.filter((one) => one === click).length;
        if (!options.loses?.(click, nth)) {
          const at = clock + (options.late?.(click, nth) ?? 0);
          const last = Math.max(at, ...coming.map((one) => one.at));
          coming.push({ at: options.keepsOrder ? last : at, click, point });
          land();
        }
      },
    },
    save: {
      latest: () =>
        options.save === null
          ? null
          : {
              save: options.save,
              lastUpdated: options.save.lastUpdated ?? null,
              receivedAt: clock,
              fromCache: false,
            },
      waitForNewer: async () => null,
    },
    log: (level, msg) => logs.push(`${level}: ${msg}`),
    wait,
    now: () => clock,
    closeMessage: async () => {},
    closePanels: async () => {
      state.at = "world";
      state.open = null;
    },
  };
  return { deps, state, logs, now: () => clock };
};
