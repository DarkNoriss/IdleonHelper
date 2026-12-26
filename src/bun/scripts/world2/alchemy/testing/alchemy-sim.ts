// A small stand-in for the game around the Alchemy screen: the bottom bar, the
// Codex, and the Brewing tab as the game's code answers clicks (#644). It
// draws nothing: it answers each read with what the Frames gave for that
// state. Prices are by the rules module. Time is virtual: only `wait` moves it.

import { type Bubble, bubbleAt } from "../../../../../shared/alchemy/bubbles";
import {
  liquidCosts,
  materialCostRange,
  tagsPrice,
} from "../../../../../shared/alchemy/formulas";
import {
  type ParticlePrice,
  particlePriceAt,
} from "../../../../../shared/alchemy/particle-upgrades";
import { shownAmount } from "../../../../../shared/alchemy/shown-amount";
import {
  type BubbleDiscounts,
  CAULDRON_ORDER,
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
import { createFakeGame } from "../../../_shared/testing/fake-game";
import {
  ALCHEMY_TABS,
  type AlchemyTab,
  bubblePoint,
  DOT_POINTS,
  EXIT,
  LEVEL_SIGN,
  PAGE_ARROWS,
  pageOf,
  panelCorner,
  PARTICLE_BUTTON,
  PARTICLE_CLICK,
  PARTICLE_PLATE,
  PARTICLE_TITLE,
  SIGNS,
  TAB_CLICKS,
  TAB_POINTS,
  TAB_V,
  upgradePoint,
} from "../alchemy-screen";
import { PERCENT_OFF, SHELF_ARROWS, TITLES } from "../panel-marks";
import {
  BARGAIN_TAG,
  BARGAIN_TAG_PANEL,
  PURCHASE,
  SHELF_ON,
} from "../panels";
import type { ModeDeps } from "../way-in";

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
  /** Whether what is bought in the shop has no place to go. */
  hasNoRoom?: boolean;
  /** What the game takes off a Bubble's price, with the tags held at first. */
  discounts: BubbleDiscounts;
  /** Whether the game loses this click; `nth` counts those of that name. */
  loses?: (click: string, nth: number) => boolean;
  /** How long after it is sent a click counts, ms. */
  late?: (click: string, nth: number) => number;
  /** Called before a click counts, by its name. */
  onClick?: (click: string, state: SimState) => void;
  /** Reads that something covers: "tab", "panel", "level", "left", "price",
   *  "button", "shelf", "tag", "percent", "tag price" or "purchase". */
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
const PANEL_GREY: Hsv = { h: 0, s: 0, v: 93 };
const NO_ROOM: Hsv = { h: 0, s: 160, v: 250 };
const CLOSED: Hsv = { h: 20, s: 100, v: 90 };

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
    clicks: [],
    bought: [],
    upgraded: [],
  };
  let clock = 1_800_000_000_000;
  let frames = 0;
  /** Clicks on their way. */
  let coming: { at: number; click: string }[] = [];
  const logs: string[] = [];
  const isCovered = (read: string) => options.covered?.(read, state) ?? false;

  // ── The game's rules ─────────────────────────────────────────────────────

  const opened = (): Bubble | null =>
    state.at === "alchemy" && state.open !== null ? bubbleAt(state.open) : null;
  const priceOf = (bubble: Bubble): ParticlePrice => {
    const price = particlePriceAt(
      bubble,
      state.levels[bubble.flatIndex]!,
      { ...options.discounts, tags: state.tags }
    );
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
    return (
      options.asksMaterial?.(bubble.flatIndex, most, state.tags) ?? most
    );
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
          state.open = null;
        }
        return;
      case "exit":
        state.at = "world";
        state.open = null;
        return;
      case "tab":
        state.tab = of as AlchemyTab;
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
      case "back":
        if (state.pages[Number(of)]! > 1) {
          state.pages[Number(of)]!--;
          state.open = null;
        }
        return;
      case "bubble":
        state.open = state.open === Number(of) ? null : Number(of);
        return;
      case "particle":
        pressParticle();
        return;
      case "upgrade":
        // Of the Bubble that is open by then, as in the game.
        pressUpgrade();
        return;
      case "shelf":
        state.shelf = 2;
        return;
      case "tag":
        if (state.tab === "liquid") {
          state.isTagOpen = !state.isTagOpen;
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

  const readPoint = (point: Point, brightV: number): Partial<SlotRead> => {
    if (state.at !== "alchemy") {
      return {};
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

  const readLine = (y: number, height: number): TextPlace[] => {
    const foot = footTexts();
    if (foot !== null && height < 20 && y === foot.corner.y + 152) {
      return foot.isHidden
        ? []
        : foot.texts.flatMap(({ x, text }) => line(text, x, priceWidth));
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
      switch (image) {
        case "ui/codex":
          return [CODEX];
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
      const places = readLine(y, height).filter(
        (place) => place.x >= x && place.x + place.width <= x + width
      );
      return {
        text: places.map(({ text }) => text).join(""),
        places,
        frame: frame(),
      };
    }
  );

  const land = () => {
    const now = coming.filter(({ at }) => at <= clock);
    coming = coming.filter(({ at }) => at > clock);
    for (const { click } of now) {
      act(click);
    }
  };

  const wait = async (ms: number) => {
    clock += ms;
    land();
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
          coming.push({ at: clock + (options.late?.(click, nth) ?? 0), click });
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
